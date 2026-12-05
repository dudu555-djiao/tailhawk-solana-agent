import { CoinGeckoLongTailClient, defaultClient } from './coingeckoClient';
import {
  analyzeOhlcvCandles,
  buildCrossAssetRegime,
  formatAge,
  formatPct,
  formatPrice,
  formatUsd,
  scoreSolanaPool,
} from './quantEngine';
import type {
  AgentTraceStep,
  AutonomousSweepResult,
  CrossAssetRegimeAnalysis,
  PoolAuditResult,
  ScoredSolanaPool,
  SolanaPool,
} from './types';

function readNodeEnv(name: string): string | undefined {
  if (typeof process !== 'undefined' && process.env) {
    return process.env[name];
  }
  return undefined;
}

async function maybeEnrichWithLlm(promptContext: string): Promise<string | null> {
  const apiKey = readNodeEnv('LLM_API_KEY')?.trim();
  if (!apiKey) return null;
  const baseUrl = (readNodeEnv('LLM_BASE_URL')?.trim() || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = readNodeEnv('LLM_MODEL')?.trim() || 'gpt-4o-mini';

  try {
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 450,
        messages: [
          {
            role: 'system',
            content:
              'You are TAILHAWK, an institutional Solana quantitative research agent. Write a concise, objective 3-bullet executive synthesis grounded strictly in the provided CoinGecko API telemetry. Do not invent numbers.',
          },
          { role: 'user', content: promptContext },
        ],
      }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

export function generatePoolAuditMarkdown(audit: Omit<PoolAuditResult, 'markdownReport'>): string {
  const { pool, ohlcvDiagnostics, executiveSummary, auditedAt } = audit;
  const lines: string[] = [
    `# TAILHAWK Deep Pool Audit — ${pool.name}`,
    '',
    `> **Data by CoinGecko API** (GeckoTerminal Solana On-Chain + CoinGecko Market Intelligence)  `,
    `> **Audited At:** ${auditedAt} | **DEX:** ${pool.dexName} | **Verdict:** \`${pool.verdict}\``,
    '',
    '## Executive Assessment',
    executiveSummary,
    '',
    '## Key Microstructure Telemetry',
    '| Metric | Value |',
    '| --- | --- |',
    `| Pool Address | \`${pool.address}\` |`,
    `| Base Token Mint | \`${pool.baseToken.address}\` |`,
    `| Price (USD) | ${formatPrice(pool.priceUsd)} |`,
    `| Pool Liquidity (Reserve) | ${formatUsd(pool.reserveUsd)} |`,
    `| 24h Volume / 1h Volume | ${formatUsd(pool.volumeUsd.h24)} / ${formatUsd(pool.volumeUsd.h1)} |`,
    `| FDV | ${formatUsd(pool.fdvUsd)} |`,
    `| Pool Age | ${formatAge(pool.ageHours)} |`,
    `| Composite Risk Score | **${pool.riskScore} / 100** |`,
    `| Opportunity Score | **${pool.opportunityScore} / 100** |`,
    `| 24h V/L Churn Ratio | ${pool.metrics.volumeToLiquidity.toFixed(2)}x |`,
    `| Tx / Unique Trader (24h) | ${pool.metrics.txPerUniqueTrader24h.toFixed(2)} (${pool.transactions.h24.uniqueTraders.toLocaleString()} traders) |`,
    `| 1h / 24h Buy Ratio | ${(pool.metrics.buyRatio1h * 100).toFixed(1)}% / ${(pool.metrics.buyRatio24h * 100).toFixed(1)}% |`,
    `| Price Change (1h / 6h / 24h) | ${formatPct(pool.priceChangePct.h1)} / ${formatPct(pool.priceChangePct.h6)} / ${formatPct(pool.priceChangePct.h24)} |`,
    '',
  ];

  if (ohlcvDiagnostics) {
    lines.push(
      '## Live Hourly OHLCV Microstructure',
      `- **Candles Analyzed:** ${ohlcvDiagnostics.candleCount}h`,
      `- **Window Range:** Low ${formatPrice(ohlcvDiagnostics.lowUsd)} — High ${formatPrice(ohlcvDiagnostics.highUsd)}`,
      `- **VWAP Proxy:** ${formatPrice(ohlcvDiagnostics.vwapProxyUsd)} (spot vs VWAP: ${formatPct(ohlcvDiagnostics.priceVsVwapPct)})`,
      `- **Max Window Drawdown:** -${ohlcvDiagnostics.maxDrawdownPct.toFixed(2)}%`,
      `- **Hourly Realized Volatility:** ${ohlcvDiagnostics.hourlyVolatilityPct.toFixed(2)}%`,
      `- **Range Expansion (Recent 6h vs Prior):** ${ohlcvDiagnostics.rangeExpansionRatio.toFixed(2)}x`,
      `- **Detected Trend Bias:** \`${ohlcvDiagnostics.trendBias}\``,
      '',
    );
  }

  lines.push('## Quantitative Risk Factor Breakdown');
  if (pool.riskFactors.length === 0) {
    lines.push('- No material microstructure red flags detected.');
  } else {
    for (const f of pool.riskFactors) {
      lines.push(`- **[${f.severity} | +${f.points} pts] ${f.label} (${f.metricValue}):** ${f.explanation}`);
    }
  }

  if (pool.signals.length > 0) {
    lines.push('', '## Constructive Microstructure Signals');
    for (const s of pool.signals) {
      lines.push(`- ${s}`);
    }
  }

  lines.push(
    '',
    '---',
    '*Generated autonomously by TAILHAWK Solana Long-Tail Intelligence Agent. Data by CoinGecko API. Not financial advice.*',
  );

  return lines.join('\n');
}

export function generateSweepBriefMarkdown(
  pools: ScoredSolanaPool[],
  crossAsset: CrossAssetRegimeAnalysis,
  focusAudit: PoolAuditResult | null,
  generatedAt: string,
  llmSynthesis: string | null = null,
): string {
  const alphaCandidates = pools
    .filter((p) => p.verdict === 'ALPHA_BREAKOUT' || p.verdict === 'HIGH_VELOCITY_WATCH')
    .sort((a, b) => b.opportunityScore - a.opportunityScore)
    .slice(0, 6);

  const highRiskAlerts = pools
    .filter((p) => p.riskScore >= 55)
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 5);

  const sol = crossAsset.assets.find((a) => a.id === 'solana');
  const btc = crossAsset.assets.find((a) => a.id === 'bitcoin');

  const lines: string[] = [
    '# TAILHAWK Autonomous Solana Long-Tail Research Brief',
    '',
    `> **Data by CoinGecko API** (CoinGecko Market Data + GeckoTerminal Solana On-Chain Feeds)  `,
    `> **Generated At:** ${generatedAt} | **Pools Audited:** ${pools.length} | **Macro Regime:** \`${crossAsset.regimeLabel}\``,
    '',
    '## 1. Cross-Asset Macro & RWA Regime Context',
    crossAsset.regimeSummary,
    '',
    `- **SOL Spot:** ${sol ? `${formatPrice(sol.currentPrice)} (${formatPct(sol.priceChange24h)} 24h, 7d Ann. Vol ${sol.realizedVolAnnualizedPct}%)` : 'N/A'}`,
    `- **BTC Spot:** ${btc ? `${formatPrice(btc.currentPrice)} (${formatPct(btc.priceChange24h)} 24h)` : 'N/A'}`,
    `- **Global Crypto Market Cap:** ${crossAsset.global ? `${formatUsd(crossAsset.global.totalMarketCapUsd)} (${formatPct(crossAsset.global.marketCapChange24hPct)} 24h)` : 'N/A'}`,
    `- **7d Hourly Correlation (Crypto ↔ Tokenized Stocks):** \`r = ${crossAsset.avgCryptoStockCorr.toFixed(2)}\``,
    `- **7d Hourly Correlation (Crypto ↔ Tokenized Gold):** \`r = ${crossAsset.avgCryptoGoldCorr.toFixed(2)}\``,
    '',
  ];

  if (llmSynthesis) {
    lines.push('## Autonomous LLM Executive Synthesis', llmSynthesis, '');
  }

  if (crossAsset.trendingRwas.length > 0) {
    lines.push('### Live Trending RWA Benchmark vs On-Chain Spot Spreads');
    lines.push('| RWA Asset | Benchmark | On-Chain Spot | Spread (bps) | 24h |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const rwa of crossAsset.trendingRwas.slice(0, 5)) {
      lines.push(
        `| ${rwa.name} (${rwa.symbol}) | ${formatPrice(rwa.benchmarkPrice)} | ${formatPrice(rwa.spotPrice)} | ${rwa.spreadBps !== null ? `${rwa.spreadBps.toFixed(1)} bps` : 'N/A'} | ${formatPct(rwa.priceChange24h)} |`,
      );
    }
    lines.push('');
  }

  lines.push('## 2. Top Long-Tail Opportunity Candidates (Risk-Adjusted)');
  lines.push('| Pool | DEX | Liquidity | 24h Vol | V/L | 1h Chg | Risk | Opp | Verdict |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const p of alphaCandidates) {
    lines.push(
      `| ${p.name} | ${p.dexName} | ${formatUsd(p.reserveUsd)} | ${formatUsd(p.volumeUsd.h24)} | ${p.metrics.volumeToLiquidity.toFixed(1)}x | ${formatPct(p.priceChangePct.h1, 1)} | ${p.riskScore}/100 | ${p.opportunityScore}/100 | \`${p.verdict}\` |`,
    );
  }
  lines.push('');

  lines.push('## 3. High-Risk / Wash-Trading & Rug-Window Alerts');
  if (highRiskAlerts.length === 0) {
    lines.push('- No pools crossed the critical 55+ risk threshold in this sweep.');
  } else {
    for (const p of highRiskAlerts) {
      const topReason = p.riskFactors[0]
        ? `${p.riskFactors[0].label} (${p.riskFactors[0].metricValue})`
        : 'Composite risk threshold exceeded';
      lines.push(
        `- **${p.name}** (${p.dexName}) — Risk **${p.riskScore}/100** | Liq ${formatUsd(p.reserveUsd)} | ${p.metrics.txPerUniqueTrader24h.toFixed(1)} tx/trader | Primary Flag: *${topReason}*`,
      );
    }
  }
  lines.push('');

  if (focusAudit) {
    lines.push(
      `## 4. Deep Microstructure Spotlight — ${focusAudit.pool.name}`,
      focusAudit.executiveSummary,
      '',
    );
    if (focusAudit.ohlcvDiagnostics) {
      lines.push(
        `- **OHLCV Trend Bias:** \`${focusAudit.ohlcvDiagnostics.trendBias}\` | **VWAP Proxy:** ${formatPrice(focusAudit.ohlcvDiagnostics.vwapProxyUsd)} (${formatPct(focusAudit.ohlcvDiagnostics.priceVsVwapPct)}) | **Max Drawdown:** -${focusAudit.ohlcvDiagnostics.maxDrawdownPct.toFixed(1)}%`,
      );
    }
  }

  lines.push(
    '',
    '---',
    '*Produced autonomously by TAILHAWK — Autonomous Solana Long-Tail Intelligence Agent. Data by CoinGecko API. For research & analytics only; not financial advice.*',
  );

  return lines.join('\n');
}

export class TailhawkAgent {
  private client: CoinGeckoLongTailClient;

  constructor(client: CoinGeckoLongTailClient = defaultClient) {
    this.client = client;
  }

  public getClient(): CoinGeckoLongTailClient {
    return this.client;
  }

  public async auditPool(pool: SolanaPool): Promise<PoolAuditResult> {
    const scored = scoreSolanaPool(pool);
    let candles = [] as Awaited<ReturnType<CoinGeckoLongTailClient['getSolanaPoolOhlcv']>>;
    try {
      candles = await this.client.getSolanaPoolOhlcv(pool.address, 48);
    } catch {
      candles = [];
    }

    const ohlcvDiagnostics = analyzeOhlcvCandles(candles);
    const topFlag = scored.riskFactors[0]
      ? `Primary risk driver is ${scored.riskFactors[0].label} (${scored.riskFactors[0].metricValue}).`
      : 'No severe microstructure red flags detected.';
    const vwapNote = ohlcvDiagnostics
      ? ` Live ${ohlcvDiagnostics.candleCount}h OHLCV reads ${ohlcvDiagnostics.trendBias} with spot ${formatPct(ohlcvDiagnostics.priceVsVwapPct)} vs VWAP proxy (${formatPrice(ohlcvDiagnostics.vwapProxyUsd)}) and -${ohlcvDiagnostics.maxDrawdownPct.toFixed(1)}% max window drawdown.`
      : '';

    const executiveSummary = `${scored.name} on ${scored.dexName} carries a TAILHAWK verdict of ${scored.verdict} (Risk ${scored.riskScore}/100, Opportunity ${scored.opportunityScore}/100) with ${formatUsd(scored.reserveUsd)} liquidity, ${formatUsd(scored.volumeUsd.h24)} 24h volume (${scored.metrics.volumeToLiquidity.toFixed(1)}x V/L), and ${scored.transactions.h24.uniqueTraders.toLocaleString()} unique traders (${scored.metrics.txPerUniqueTrader24h.toFixed(1)} tx/trader). ${topFlag}${vwapNote}`;

    const auditedAt = new Date().toISOString();
    const base = {
      pool: scored,
      candles,
      ohlcvDiagnostics,
      executiveSummary,
      auditedAt,
    };

    return {
      ...base,
      markdownReport: generatePoolAuditMarkdown(base),
    };
  }

  public async auditByQuery(queryOrAddress: string): Promise<PoolAuditResult | null> {
    const matches = await this.client.searchSolanaPools(queryOrAddress);
    if (matches.length === 0) return null;
    // Exact address match first, otherwise highest liquidity/volume match
    const exact = matches.find(
      (p) =>
        p.address.toLowerCase() === queryOrAddress.trim().toLowerCase() ||
        p.baseToken.address.toLowerCase() === queryOrAddress.trim().toLowerCase(),
    );
    const chosen =
      exact ??
      [...matches].sort((a, b) => b.volumeUsd.h24 - a.volumeUsd.h24 || b.reserveUsd - a.reserveUsd)[0];
    return this.auditPool(chosen);
  }

  public async analyzeCrossAssetRegime(): Promise<CrossAssetRegimeAnalysis> {
    const [crypto, stocks, gold, trendingRwas, global] = await Promise.all([
      this.client.getCryptoBenchmarks().catch(() => []),
      this.client.getTokenizedStocks(8).catch(() => []),
      this.client.getTokenizedGold(4).catch(() => []),
      this.client.getTrendingRwas().catch(() => []),
      this.client.getGlobalMarketSummary().catch(() => null),
    ]);
    return buildCrossAssetRegime(crypto, stocks, gold, trendingRwas, global);
  }

  public async runAutonomousSweep(
    onTraceUpdate?: (steps: AgentTraceStep[]) => void,
  ): Promise<AutonomousSweepResult> {
    const sweepId = `TH-${Date.now().toString(36).toUpperCase()}`;
    const trace: AgentTraceStep[] = [
      {
        id: 'discovery',
        stage: 1,
        title: 'Solana On-Chain Long-Tail Discovery Sweep',
        status: 'pending',
        detail: 'Queued trending, newly created, and top liquidity pools via CoinGecko / GeckoTerminal.',
        timestamp: new Date().toISOString(),
      },
      {
        id: 'quant-triage',
        stage: 2,
        title: '6-Factor Rug, Wash-Trading & Velocity Scoring',
        status: 'pending',
        detail: 'Waiting for pool telemetry to score V/L churn, FDV distortion, and wallet concentration.',
        timestamp: new Date().toISOString(),
      },
      {
        id: 'cross-asset',
        stage: 3,
        title: 'Cross-Asset Regime & RWA Correlation Matrix',
        status: 'pending',
        detail: 'Queued 168h hourly log-return correlations across Solana Crypto, xStocks/bStocks & Gold.',
        timestamp: new Date().toISOString(),
      },
      {
        id: 'ohlcv-audit',
        stage: 4,
        title: 'Autonomous Deep Pool OHLCV Microstructure Audit',
        status: 'pending',
        detail: 'Waiting to select top risk-adjusted Solana candidate for live 48h OHLCV inspection.',
        timestamp: new Date().toISOString(),
      },
      {
        id: 'brief-synthesis',
        stage: 5,
        title: 'Due-Diligence Brief & Actionable Memo Synthesis',
        status: 'pending',
        detail: 'Queued structured Markdown + JSON research artifact generation.',
        timestamp: new Date().toISOString(),
      },
    ];

    const emit = () => onTraceUpdate?.(trace.map((t) => ({ ...t })));
    emit();

    // Stage 1: Discovery
    const s1Start = Date.now();
    trace[0].status = 'running';
    trace[0].detail = 'Fetching live Solana trending_pools, new_pools, and top pools from CoinGecko/GeckoTerminal...';
    emit();

    const [rawTrending, rawNew, rawTop] = await Promise.all([
      this.client.getSolanaTrendingPools(1),
      this.client.getSolanaNewPools(1),
      this.client.getSolanaTopPools(1).catch(() => []),
    ]);

    trace[0].status = 'completed';
    trace[0].durationMs = Date.now() - s1Start;
    trace[0].timestamp = new Date().toISOString();
    trace[0].detail = `Ingested ${rawTrending.length} trending, ${rawNew.length} newly launched, and ${rawTop.length} top liquidity Solana pools.`;
    emit();

    // Stage 2: Quant Triage
    const s2Start = Date.now();
    trace[1].status = 'running';
    trace[1].detail = 'Evaluating liquidity traps, FDV overhang, tx-per-trader wash signatures, and order-flow skew...';
    emit();

    const trendingPools = rawTrending.map(scoreSolanaPool);
    const newPools = rawNew.map(scoreSolanaPool);
    const topPools = rawTop.map(scoreSolanaPool);

    // Deduplicate combined universe by pool address, preferring trending > new > top
    const dedupMap = new Map<string, ScoredSolanaPool>();
    for (const p of [...trendingPools, ...newPools, ...topPools]) {
      if (!dedupMap.has(p.address)) {
        dedupMap.set(p.address, p);
      }
    }
    const pools = Array.from(dedupMap.values());
    const alphaCount = pools.filter((p) => p.verdict === 'ALPHA_BREAKOUT').length;
    const rugCount = pools.filter((p) => p.verdict === 'WASH_OR_RUG_ALERT').length;

    trace[1].status = 'completed';
    trace[1].durationMs = Date.now() - s2Start;
    trace[1].timestamp = new Date().toISOString();
    trace[1].detail = `Scored ${pools.length} unique Solana pools: ${alphaCount} ALPHA_BREAKOUT candidates, ${rugCount} WASH_OR_RUG_ALERT flags.`;
    emit();

    // Stage 3: Cross-Asset Correlation
    const s3Start = Date.now();
    trace[2].status = 'running';
    trace[2].detail = 'Pulling 7d hourly sparklines for Solana Crypto, Tokenized Stocks, Gold & Trending RWAs...';
    emit();

    const crossAsset = await this.analyzeCrossAssetRegime();

    trace[2].status = crossAsset.assets.length >= 4 ? 'completed' : 'warning';
    trace[2].durationMs = Date.now() - s3Start;
    trace[2].timestamp = new Date().toISOString();
    trace[2].detail = `Computed ${crossAsset.assets.length}×${crossAsset.assets.length} correlation matrix (${crossAsset.regimeLabel}; Crypto↔Stocks r=${crossAsset.avgCryptoStockCorr.toFixed(2)}, ${crossAsset.trendingRwas.length} trending RWAs).`;
    emit();

    // Stage 4: Deep OHLCV Audit on top risk-adjusted long-tail candidate
    const s4Start = Date.now();
    trace[3].status = 'running';
    const focusCandidate =
      [...trendingPools, ...newPools]
        .filter((p) => p.reserveUsd >= 10_000)
        .sort((a, b) => b.opportunityScore - b.riskScore * 0.45 - (a.opportunityScore - a.riskScore * 0.45))[0] ??
      pools[0] ??
      null;

    trace[3].detail = focusCandidate
      ? `Pulling 48h hourly OHLCV microstructure candles for ${focusCandidate.name} (${focusCandidate.dexName})...`
      : 'No eligible pool available for OHLCV inspection.';
    emit();

    const focusAudit = focusCandidate ? await this.auditPool(focusCandidate) : null;

    trace[3].status = focusAudit ? 'completed' : 'warning';
    trace[3].durationMs = Date.now() - s4Start;
    trace[3].timestamp = new Date().toISOString();
    trace[3].detail = focusAudit
      ? `Audited ${focusAudit.pool.name}: ${focusAudit.candles.length} candles, bias=${focusAudit.ohlcvDiagnostics?.trendBias ?? 'N/A'}, risk=${focusAudit.pool.riskScore}/100.`
      : 'Skipped deep OHLCV audit.';
    emit();

    // Stage 5: Synthesis
    const s5Start = Date.now();
    trace[4].status = 'running';
    trace[4].detail = 'Compiling structured research memo & JSON telemetry pack...';
    emit();

    const generatedAt = new Date().toISOString();
    const llmPrompt = `Regime: ${crossAsset.regimeLabel}. ${crossAsset.regimeSummary}. Top candidate: ${focusAudit?.executiveSummary ?? 'None'}. Total pools: ${pools.length}, high-risk alerts: ${rugCount}.`;
    const llmSynthesis = await maybeEnrichWithLlm(llmPrompt);
    const markdownBrief = generateSweepBriefMarkdown(pools, crossAsset, focusAudit, generatedAt, llmSynthesis);

    trace[4].status = 'completed';
    trace[4].durationMs = Date.now() - s5Start;
    trace[4].timestamp = new Date().toISOString();
    trace[4].detail = `Research brief ready (${markdownBrief.length.toLocaleString()} chars${llmSynthesis ? ', LLM-enriched' : ', deterministic quant synthesis'}).`;
    emit();

    return {
      sweepId,
      generatedAt,
      pools,
      trendingPools,
      newPools,
      topPools,
      focusAudit,
      crossAsset,
      trace,
      markdownBrief,
      telemetry: this.client.getTelemetry(),
    };
  }
}

export const defaultAgent = new TailhawkAgent(defaultClient);
