import type {
  ApiClientConfig,
  ApiTelemetry,
  ApiTier,
  AssetClass,
  CrossAssetMarket,
  GlobalMarketSummary,
  OhlcvCandle,
  SolanaPool,
  TrendingRwaAsset,
  TxWindowStats,
} from './types';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const GT_BASE_URL = 'https://api.geckoterminal.com/api/v2';
const CG_PUBLIC_BASE_URL = 'https://api.coingecko.com/api/v3';
const CG_PRO_BASE_URL = 'https://pro-api.coingecko.com/api/v3';

function readEnv(key: string): string | undefined {
  if (typeof process !== 'undefined' && process.env) {
    return process.env[key];
  }
  return undefined;
}

function safeNum(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function safeNullableNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseTxWindow(raw: Record<string, unknown> | undefined): TxWindowStats {
  const buys = safeNum(raw?.buys);
  const sells = safeNum(raw?.sells);
  const buyers = safeNum(raw?.buyers);
  const sellers = safeNum(raw?.sellers);
  const uniqueTraders = safeNum(raw?.unique_traders, Math.max(buyers, sellers));
  return { buys, sells, buyers, sellers, uniqueTraders };
}

export class CoinGeckoLongTailClient {
  private apiKey?: string;
  private tier: ApiTier;
  private minSpacingMs: number;
  private cache = new Map<string, CacheEntry<unknown>>();
  private queue: Promise<void> = Promise.resolve();
  private lastRequestAt = 0;

  private telemetry: ApiTelemetry = {
    tier: 'public',
    totalRequests: 0,
    cacheHits: 0,
    rateLimitedRetries: 0,
    errors: 0,
    lastSyncedAt: null,
    activeEndpoints: [],
  };

  constructor(config?: ApiClientConfig) {
    const envKey = readEnv('COINGECKO_API_KEY')?.trim() || undefined;
    const envTier = (readEnv('COINGECKO_API_TIER')?.trim().toLowerCase() as ApiTier | undefined) || undefined;

    this.apiKey = config?.apiKey?.trim() || envKey;
    if (config?.tier) {
      this.tier = config.tier;
    } else if (envTier === 'pro' || envTier === 'demo' || envTier === 'public') {
      this.tier = envTier;
    } else {
      this.tier = this.apiKey ? 'demo' : 'public';
    }
    this.minSpacingMs = config?.minSpacingMs ?? (this.tier === 'public' ? 550 : 180);
    this.telemetry.tier = this.tier;
  }

  public configure(config: ApiClientConfig): void {
    this.apiKey = config.apiKey?.trim() || undefined;
    this.tier = config.tier ?? (this.apiKey ? 'demo' : 'public');
    this.minSpacingMs = config.minSpacingMs ?? (this.tier === 'public' ? 550 : 180);
    this.telemetry.tier = this.tier;
  }

  public clearCache(): void {
    this.cache.clear();
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const keys: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const k = window.localStorage.key(i);
          if (k && k.startsWith('tailhawk_cache_')) keys.push(k);
        }
        keys.forEach((k) => window.localStorage.removeItem(k));
      } catch {
        // ignore storage quota errors
      }
    }
  }

  public getTelemetry(): ApiTelemetry {
    return {
      ...this.telemetry,
      activeEndpoints: [...this.telemetry.activeEndpoints],
    };
  }

  private getCoinGeckoBaseUrl(): string {
    return this.tier === 'pro' && this.apiKey ? CG_PRO_BASE_URL : CG_PUBLIC_BASE_URL;
  }

  private buildHeaders(target: 'coingecko' | 'geckoterminal'): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: target === 'geckoterminal' ? 'application/json;version=20230203' : 'application/json',
    };
    if (target === 'coingecko' && this.apiKey) {
      if (this.tier === 'pro') {
        headers['x-cg-pro-api-key'] = this.apiKey;
      } else if (this.tier === 'demo') {
        headers['x-cg-demo-api-key'] = this.apiKey;
      }
    }
    return headers;
  }

  private readCache<T>(cacheKey: string): T | null {
    const now = Date.now();
    const mem = this.cache.get(cacheKey);
    if (mem && mem.expiresAt > now) {
      this.telemetry.cacheHits += 1;
      return mem.data as T;
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(`tailhawk_cache_${cacheKey}`);
        if (raw) {
          const parsed = JSON.parse(raw) as CacheEntry<T>;
          if (parsed.expiresAt > now) {
            this.cache.set(cacheKey, parsed);
            this.telemetry.cacheHits += 1;
            return parsed.data;
          }
        }
      } catch {
        // ignore parse/storage errors
      }
    }
    return null;
  }

  private writeCache<T>(cacheKey: string, data: T, ttlMs: number): void {
    const entry: CacheEntry<T> = { data, expiresAt: Date.now() + ttlMs };
    this.cache.set(cacheKey, entry);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(`tailhawk_cache_${cacheKey}`, JSON.stringify(entry));
      } catch {
        // ignore quota errors
      }
    }
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const wait = Math.max(0, this.minSpacingMs - (Date.now() - this.lastRequestAt));
      if (wait > 0) {
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
      this.lastRequestAt = Date.now();
      return fn();
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async fetchJson<T>(
    url: string,
    target: 'coingecko' | 'geckoterminal',
    endpointTag: string,
    ttlMs = 60_000,
    maxRetries = 2,
  ): Promise<T> {
    const cacheKey = `${target}:${this.tier}:${url}`;
    const cached = this.readCache<T>(cacheKey);
    if (cached !== null) {
      return cached;
    }

    return this.enqueue(async () => {
      // Double-check cache after acquiring queue slot
      const secondCheck = this.readCache<T>(cacheKey);
      if (secondCheck !== null) return secondCheck;

      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        this.telemetry.totalRequests += 1;
        try {
          const response = await fetch(url, {
            method: 'GET',
            headers: this.buildHeaders(target),
          });

          if (response.status === 429 && attempt < maxRetries) {
            this.telemetry.rateLimitedRetries += 1;
            const retryAfter = safeNum(response.headers.get('retry-after'), 2 + attempt * 2);
            await new Promise((resolve) => setTimeout(resolve, Math.min(retryAfter, 6) * 1000));
            continue;
          }

          if (!response.ok) {
            this.telemetry.errors += 1;
            throw new Error(`HTTP ${response.status} from ${endpointTag}`);
          }

          const json = (await response.json()) as T;
          this.telemetry.lastSyncedAt = new Date().toISOString();
          if (!this.telemetry.activeEndpoints.includes(endpointTag)) {
            this.telemetry.activeEndpoints.push(endpointTag);
          }
          this.writeCache(cacheKey, json, ttlMs);
          return json;
        } catch (err) {
          if (attempt === maxRetries) {
            this.telemetry.errors += 1;
            throw err;
          }
          await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
        }
      }
      throw new Error(`Exhausted retries for ${endpointTag}`);
    });
  }

  private parseGeckoTerminalPools(
    payload: {
      data?: Array<Record<string, unknown>>;
      included?: Array<Record<string, unknown>>;
    },
    sourceFeed: SolanaPool['sourceFeed'],
  ): SolanaPool[] {
    const includedMap = new Map<string, Record<string, unknown>>();
    for (const item of payload.included ?? []) {
      const id = String(item.id ?? '');
      if (id) includedMap.set(id, item);
    }

    const nowMs = Date.now();
    const pools: SolanaPool[] = [];

    for (const raw of payload.data ?? []) {
      const attrs = (raw.attributes ?? {}) as Record<string, unknown>;
      const rels = (raw.relationships ?? {}) as Record<string, { data?: { id?: string } }>;
      const baseId = rels.base_token?.data?.id ?? '';
      const quoteId = rels.quote_token?.data?.id ?? '';
      const dexId = rels.dex?.data?.id ?? 'solana-dex';

      const baseInc = (includedMap.get(baseId)?.attributes ?? {}) as Record<string, unknown>;
      const quoteInc = (includedMap.get(quoteId)?.attributes ?? {}) as Record<string, unknown>;
      const dexInc = (includedMap.get(dexId)?.attributes ?? {}) as Record<string, unknown>;

      const createdAt = typeof attrs.pool_created_at === 'string' ? attrs.pool_created_at : null;
      const ageHours =
        createdAt && !Number.isNaN(Date.parse(createdAt))
          ? Math.max(0.05, (nowMs - Date.parse(createdAt)) / 3_600_000)
          : null;

      const vol = (attrs.volume_usd ?? {}) as Record<string, unknown>;
      const chg = (attrs.price_change_percentage ?? {}) as Record<string, unknown>;
      const txns = (attrs.transactions ?? {}) as Record<string, Record<string, unknown>>;

      const rawName = String(attrs.name ?? 'UNKNOWN / SOL');
      const [fallbackBase = 'TOKEN', fallbackQuote = 'SOL'] = rawName.split('/').map((s) => s.trim());

      pools.push({
        id: String(raw.id ?? attrs.address ?? Math.random()),
        address: String(attrs.address ?? ''),
        name: rawName,
        dexId,
        dexName: String(dexInc.name ?? dexId.replace(/-/g, ' ')),
        poolCreatedAt: createdAt,
        ageHours,
        baseToken: {
          address: String(baseInc.address ?? baseId.replace(/^solana_/, '')),
          symbol: String(baseInc.symbol ?? fallbackBase),
          name: String(baseInc.name ?? fallbackBase),
          imageUrl: typeof baseInc.image_url === 'string' ? baseInc.image_url : null,
          coingeckoCoinId: typeof baseInc.coingecko_coin_id === 'string' ? baseInc.coingecko_coin_id : null,
        },
        quoteToken: {
          address: String(quoteInc.address ?? quoteId.replace(/^solana_/, '')),
          symbol: String(quoteInc.symbol ?? fallbackQuote),
          name: String(quoteInc.name ?? fallbackQuote),
          imageUrl: typeof quoteInc.image_url === 'string' ? quoteInc.image_url : null,
          coingeckoCoinId: typeof quoteInc.coingecko_coin_id === 'string' ? quoteInc.coingecko_coin_id : null,
        },
        priceUsd: safeNum(attrs.base_token_price_usd),
        fdvUsd: safeNullableNum(attrs.fdv_usd),
        marketCapUsd: safeNullableNum(attrs.market_cap_usd),
        reserveUsd: safeNum(attrs.reserve_in_usd),
        volumeUsd: {
          m5: safeNum(vol.m5),
          m15: safeNum(vol.m15),
          m30: safeNum(vol.m30),
          h1: safeNum(vol.h1),
          h6: safeNum(vol.h6),
          h24: safeNum(vol.h24),
        },
        priceChangePct: {
          m5: safeNum(chg.m5),
          m15: safeNum(chg.m15),
          m30: safeNum(chg.m30),
          h1: safeNum(chg.h1),
          h6: safeNum(chg.h6),
          h24: safeNum(chg.h24),
        },
        transactions: {
          m5: parseTxWindow(txns.m5),
          h1: parseTxWindow(txns.h1),
          h24: parseTxWindow(txns.h24),
        },
        sourceFeed,
      });
    }

    return pools;
  }

  public async getSolanaTrendingPools(page = 1): Promise<SolanaPool[]> {
    const url = `${GT_BASE_URL}/networks/solana/trending_pools?include=base_token,quote_token,dex&page=${page}`;
    const payload = await this.fetchJson<{ data?: Array<Record<string, unknown>>; included?: Array<Record<string, unknown>> }>(
      url,
      'geckoterminal',
      'GT /networks/solana/trending_pools',
      60_000,
    );
    return this.parseGeckoTerminalPools(payload, 'trending');
  }

  public async getSolanaNewPools(page = 1): Promise<SolanaPool[]> {
    const url = `${GT_BASE_URL}/networks/solana/new_pools?include=base_token,quote_token,dex&page=${page}`;
    const payload = await this.fetchJson<{ data?: Array<Record<string, unknown>>; included?: Array<Record<string, unknown>> }>(
      url,
      'geckoterminal',
      'GT /networks/solana/new_pools',
      60_000,
    );
    return this.parseGeckoTerminalPools(payload, 'new');
  }

  public async getSolanaTopPools(page = 1): Promise<SolanaPool[]> {
    const url = `${GT_BASE_URL}/networks/solana/pools?include=base_token,quote_token,dex&page=${page}`;
    const payload = await this.fetchJson<{ data?: Array<Record<string, unknown>>; included?: Array<Record<string, unknown>> }>(
      url,
      'geckoterminal',
      'GT /networks/solana/pools',
      90_000,
    );
    return this.parseGeckoTerminalPools(payload, 'top');
  }

  public async searchSolanaPools(query: string): Promise<SolanaPool[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const url = `${GT_BASE_URL}/search/pools?query=${encodeURIComponent(trimmed)}&network=solana&include=base_token,quote_token,dex&page=1`;
    const payload = await this.fetchJson<{ data?: Array<Record<string, unknown>>; included?: Array<Record<string, unknown>> }>(
      url,
      'geckoterminal',
      'GT /search/pools?network=solana',
      45_000,
    );
    return this.parseGeckoTerminalPools(payload, 'search');
  }

  public async getSolanaPoolOhlcv(poolAddress: string, limit = 48): Promise<OhlcvCandle[]> {
    const url = `${GT_BASE_URL}/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/hour?aggregate=1&limit=${limit}`;
    const payload = await this.fetchJson<{
      data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
    }>(url, 'geckoterminal', 'GT /networks/solana/pools/{address}/ohlcv/hour', 60_000);

    const list = payload.data?.attributes?.ohlcv_list ?? [];
    return list
      .map((row) => ({
        timestamp: safeNum(row[0]),
        open: safeNum(row[1]),
        high: safeNum(row[2]),
        low: safeNum(row[3]),
        close: safeNum(row[4]),
        volume: safeNum(row[5]),
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
  }

  private mapCoinMarkets(
    rows: Array<Record<string, unknown>>,
    assetClass: AssetClass,
  ): CrossAssetMarket[] {
    return rows.map((row) => {
      const sparkObj = (row.sparkline_in_7d ?? {}) as { price?: number[] };
      const spark = Array.isArray(sparkObj.price)
        ? sparkObj.price.map((v) => safeNum(v)).filter((v) => v > 0)
        : [];
      return {
        id: String(row.id ?? ''),
        symbol: String(row.symbol ?? '').toUpperCase(),
        name: String(row.name ?? ''),
        assetClass,
        image: String(row.image ?? ''),
        currentPrice: safeNum(row.current_price),
        marketCap: safeNum(row.market_cap),
        volume24h: safeNum(row.total_volume),
        priceChange24h: safeNum(row.price_change_percentage_24h),
        priceChange7d: safeNum(row.price_change_percentage_7d_in_currency),
        sparkline7d: spark,
        realizedVolAnnualizedPct: 0,
        betaVsSol: 0,
      };
    });
  }

  public async getCryptoBenchmarks(): Promise<CrossAssetMarket[]> {
    const ids = 'solana,bitcoin,ethereum,jupiter-exchange-solana,raydium,jito-governance-token';
    const url = `${this.getCoinGeckoBaseUrl()}/coins/markets?vs_currency=usd&ids=${ids}&order=market_cap_desc&per_page=10&page=1&sparkline=true&price_change_percentage=24h,7d`;
    const rows = await this.fetchJson<Array<Record<string, unknown>>>(
      url,
      'coingecko',
      'CG /api/v3/coins/markets (Solana & Crypto Core)',
      180_000,
    );
    return this.mapCoinMarkets(rows, 'CRYPTO');
  }

  public async getTokenizedStocks(perPage = 6): Promise<CrossAssetMarket[]> {
    const url = `${this.getCoinGeckoBaseUrl()}/coins/markets?vs_currency=usd&category=tokenized-stock&order=market_cap_desc&per_page=${perPage}&page=1&sparkline=true&price_change_percentage=24h,7d`;
    const rows = await this.fetchJson<Array<Record<string, unknown>>>(
      url,
      'coingecko',
      'CG /api/v3/coins/markets?category=tokenized-stock',
      180_000,
    );
    return this.mapCoinMarkets(rows, 'TOKENIZED_STOCK');
  }

  public async getTokenizedGold(perPage = 4): Promise<CrossAssetMarket[]> {
    const url = `${this.getCoinGeckoBaseUrl()}/coins/markets?vs_currency=usd&category=tokenized-gold&order=market_cap_desc&per_page=${perPage}&page=1&sparkline=true&price_change_percentage=24h,7d`;
    const rows = await this.fetchJson<Array<Record<string, unknown>>>(
      url,
      'coingecko',
      'CG /api/v3/coins/markets?category=tokenized-gold',
      180_000,
    );
    return this.mapCoinMarkets(rows, 'TOKENIZED_GOLD');
  }

  public async getTrendingRwas(): Promise<TrendingRwaAsset[]> {
    const url = `${this.getCoinGeckoBaseUrl()}/search/trending`;
    const payload = await this.fetchJson<{ rwas?: Array<Record<string, unknown>> }>(
      url,
      'coingecko',
      'CG /api/v3/search/trending (Trending RWAs)',
      180_000,
    );

    return (payload.rwas ?? []).map((item) => {
      const data = (item.data ?? {}) as Record<string, unknown>;
      const benchmarkPrice = safeNullableNum(data.benchmark_price);
      const spotPrice = safeNullableNum(data.spot_price);
      const spreadBps =
        benchmarkPrice && spotPrice && benchmarkPrice > 0
          ? ((spotPrice - benchmarkPrice) / benchmarkPrice) * 10_000
          : null;

      return {
        id: String(item.id ?? ''),
        name: String(item.name ?? ''),
        symbol: String(item.symbol ?? '').toUpperCase(),
        thumb: String(item.thumb ?? ''),
        marketCapRank: safeNullableNum(item.market_cap_rank),
        benchmarkPrice,
        spotPrice,
        spreadBps,
        priceChange24h: safeNullableNum(data.price_change_percentage_24h),
      };
    });
  }

  public async getGlobalMarketSummary(): Promise<GlobalMarketSummary | null> {
    const url = `${this.getCoinGeckoBaseUrl()}/global`;
    const payload = await this.fetchJson<{ data?: Record<string, unknown> }>(
      url,
      'coingecko',
      'CG /api/v3/global',
      180_000,
    );
    const data = payload.data;
    if (!data) return null;

    const totalMcap = (data.total_market_cap ?? {}) as Record<string, unknown>;
    const totalVol = (data.total_volume ?? {}) as Record<string, unknown>;
    const dom = (data.market_cap_percentage ?? {}) as Record<string, unknown>;

    return {
      totalMarketCapUsd: safeNum(totalMcap.usd),
      totalVolume24hUsd: safeNum(totalVol.usd),
      marketCapChange24hPct: safeNum(data.market_cap_change_percentage_24h_usd),
      btcDominancePct: safeNum(dom.btc),
      ethDominancePct: safeNum(dom.eth),
      activeCryptocurrencies: safeNum(data.active_cryptocurrencies),
    };
  }
}

export const defaultClient = new CoinGeckoLongTailClient();
