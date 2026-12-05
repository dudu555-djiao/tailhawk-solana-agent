export type ApiTier = 'public' | 'demo' | 'pro';

export interface ApiClientConfig {
  apiKey?: string;
  tier?: ApiTier;
  minSpacingMs?: number;
}

export interface ApiTelemetry {
  tier: ApiTier;
  totalRequests: number;
  cacheHits: number;
  rateLimitedRetries: number;
  errors: number;
  lastSyncedAt: string | null;
  activeEndpoints: string[];
}

export interface TxWindowStats {
  buys: number;
  sells: number;
  buyers: number;
  sellers: number;
  uniqueTraders: number;
}

export interface SolanaPool {
  id: string;
  address: string;
  name: string;
  dexId: string;
  dexName: string;
  poolCreatedAt: string | null;
  ageHours: number | null;
  baseToken: {
    address: string;
    symbol: string;
    name: string;
    imageUrl: string | null;
    coingeckoCoinId: string | null;
  };
  quoteToken: {
    address: string;
    symbol: string;
    name: string;
    imageUrl: string | null;
    coingeckoCoinId: string | null;
  };
  priceUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  reserveUsd: number;
  volumeUsd: {
    m5: number;
    m15: number;
    m30: number;
    h1: number;
    h6: number;
    h24: number;
  };
  priceChangePct: {
    m5: number;
    m15: number;
    m30: number;
    h1: number;
    h6: number;
    h24: number;
  };
  transactions: {
    m5: TxWindowStats;
    h1: TxWindowStats;
    h24: TxWindowStats;
  };
  sourceFeed: 'trending' | 'new' | 'top' | 'search';
}

export interface OhlcvCandle {
  timestamp: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface OhlcvDiagnostics {
  candleCount: number;
  highUsd: number;
  lowUsd: number;
  vwapProxyUsd: number;
  priceVsVwapPct: number;
  maxDrawdownPct: number;
  hourlyVolatilityPct: number;
  rangeExpansionRatio: number;
  trendBias: 'ACCUMULATION' | 'DISTRIBUTION' | 'CONSOLIDATION' | 'VOLATILE_WHIPSAW';
}

export type RiskSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type AgentVerdict =
  | 'ALPHA_BREAKOUT'
  | 'HIGH_VELOCITY_WATCH'
  | 'ESTABLISHED_CORE'
  | 'ELEVATED_RISK'
  | 'WASH_OR_RUG_ALERT';

export interface RiskFactor {
  id: string;
  label: string;
  severity: RiskSeverity;
  points: number;
  metricValue: string;
  explanation: string;
}

export interface ScoredSolanaPool extends SolanaPool {
  riskScore: number; // 0 (safest) to 100 (extreme rug/wash risk)
  opportunityScore: number; // 0 to 100 momentum + organic participation score
  verdict: AgentVerdict;
  metrics: {
    volumeToLiquidity: number;
    fdvToLiquidity: number | null;
    txPerUniqueTrader24h: number;
    buyRatio24h: number;
    buyRatio1h: number;
    hourlyVelocityShare: number; // h1 vol / (h24 vol / 24)
    totalTx24h: number;
  };
  riskFactors: RiskFactor[];
  signals: string[];
}

export type AssetClass = 'CRYPTO' | 'TOKENIZED_STOCK' | 'TOKENIZED_GOLD';

export interface CrossAssetMarket {
  id: string;
  symbol: string;
  name: string;
  assetClass: AssetClass;
  image: string;
  currentPrice: number;
  marketCap: number;
  volume24h: number;
  priceChange24h: number;
  priceChange7d: number;
  sparkline7d: number[];
  realizedVolAnnualizedPct: number;
  betaVsSol: number;
}

export interface TrendingRwaAsset {
  id: string;
  name: string;
  symbol: string;
  thumb: string;
  marketCapRank: number | null;
  benchmarkPrice: number | null;
  spotPrice: number | null;
  spreadBps: number | null;
  priceChange24h: number | null;
}

export interface GlobalMarketSummary {
  totalMarketCapUsd: number;
  totalVolume24hUsd: number;
  marketCapChange24hPct: number;
  btcDominancePct: number;
  ethDominancePct: number;
  activeCryptocurrencies: number;
}

export interface CrossAssetRegimeAnalysis {
  assets: CrossAssetMarket[];
  matrixLabels: string[];
  correlationMatrix: number[][];
  avgCryptoStockCorr: number;
  avgCryptoGoldCorr: number;
  regimeLabel:
    | 'CRYPTO_DECOUPLED_ALPHA'
    | 'EQUITY_BETA_COUPLED'
    | 'GOLD_SAFE_HAVEN_ROTATION'
    | 'CROSS_ASSET_DISPERSION';
  regimeSummary: string;
  trendingRwas: TrendingRwaAsset[];
  global: GlobalMarketSummary | null;
  computedAt: string;
}

export interface AgentTraceStep {
  id: string;
  stage: number;
  title: string;
  status: 'pending' | 'running' | 'completed' | 'warning';
  detail: string;
  durationMs?: number;
  timestamp: string;
}

export interface PoolAuditResult {
  pool: ScoredSolanaPool;
  candles: OhlcvCandle[];
  ohlcvDiagnostics: OhlcvDiagnostics | null;
  executiveSummary: string;
  markdownReport: string;
  auditedAt: string;
}

export interface AutonomousSweepResult {
  sweepId: string;
  generatedAt: string;
  pools: ScoredSolanaPool[];
  trendingPools: ScoredSolanaPool[];
  newPools: ScoredSolanaPool[];
  topPools: ScoredSolanaPool[];
  focusAudit: PoolAuditResult | null;
  crossAsset: CrossAssetRegimeAnalysis;
  trace: AgentTraceStep[];
  markdownBrief: string;
  telemetry: ApiTelemetry;
}
