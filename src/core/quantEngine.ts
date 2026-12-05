import type {
  AgentVerdict,
  CrossAssetMarket,
  CrossAssetRegimeAnalysis,
  GlobalMarketSummary,
  OhlcvCandle,
  OhlcvDiagnostics,
  RiskFactor,
  ScoredSolanaPool,
  SolanaPool,
  TrendingRwaAsset,
} from './types';

export function formatUsd(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  const abs = Math.abs(val);
  if (abs >= 1e12) return `$${(val / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(val / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(val / 1e3).toFixed(1)}K`;
  return `$${val.toFixed(2)}`;
}

export function formatPrice(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val) || val === 0) return '$0.00';
  if (val >= 1000) return `$${val.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (val >= 1) return `$${val.toFixed(4)}`;
  if (val >= 0.01) return `$${val.toFixed(5)}`;
  if (val >= 0.0001) return `$${val.toFixed(6)}`;
  return `$${val.toExponential(3)}`;
}

export function formatPct(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}%`;
}

export function formatAge(ageHours: number | null): string {
  if (ageHours === null || !Number.isFinite(ageHours)) return 'Unknown';
  if (ageHours < 1) return `${Math.max(1, Math.round(ageHours * 60))}m`;
  if (ageHours < 48) return `${ageHours.toFixed(1)}h`;
  return `${Math.round(ageHours / 24)}d`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function scoreSolanaPool(pool: SolanaPool): ScoredSolanaPool {
  const reserve = Math.max(0, pool.reserveUsd);
  const vol24h = Math.max(0, pool.volumeUsd.h24);
  const vol1h = Math.max(0, pool.volumeUsd.h1);

  const volumeToLiquidity = reserve > 0 ? vol24h / reserve : vol24h > 0 ? 999 : 0;
  const fdvToLiquidity = pool.fdvUsd && reserve > 0 ? pool.fdvUsd / reserve : null;

  const totalTx24h = pool.transactions.h24.buys + pool.transactions.h24.sells;
  const unique24h = Math.max(1, pool.transactions.h24.uniqueTraders);
  const txPerUniqueTrader24h = totalTx24h > 0 ? totalTx24h / unique24h : 0;

  const buyRatio24h = totalTx24h > 0 ? pool.transactions.h24.buys / totalTx24h : 0.5;
  const totalTx1h = pool.transactions.h1.buys + pool.transactions.h1.sells;
  const buyRatio1h = totalTx1h > 0 ? pool.transactions.h1.buys / totalTx1h : buyRatio24h;

  const avgHourlyVol = vol24h / 24;
  const hourlyVelocityShare = avgHourlyVol > 0 ? vol1h / avgHourlyVol : vol1h > 0 ? 5 : 0;

  const riskFactors: RiskFactor[] = [];
  const signals: string[] = [];

  // 1. Liquidity Depth Risk
  if (reserve < 5_000) {
    riskFactors.push({
      id: 'thin-liquidity',
      label: 'Micro Liquidity Trap',
      severity: 'CRITICAL',
      points: 28,
      metricValue: formatUsd(reserve),
      explanation: 'Pool depth under $5K creates severe slippage and single-wallet rug exit risk.',
    });
  } else if (reserve < 25_000) {
    riskFactors.push({
      id: 'shallow-liquidity',
      label: 'Shallow Pool Depth',
      severity: 'HIGH',
      points: 17,
      metricValue: formatUsd(reserve),
      explanation: 'Liquidity below $25K can be moved sharply by modest market orders.',
    });
  } else if (reserve < 100_000) {
    riskFactors.push({
      id: 'moderate-liquidity',
      label: 'Long-Tail Liquidity Tier',
      severity: 'MEDIUM',
      points: 8,
      metricValue: formatUsd(reserve),
      explanation: 'Active long-tail pool; position sizing should stay below 1% of reserve depth.',
    });
  } else {
    signals.push(`Deep liquidity anchor (${formatUsd(reserve)})`);
  }

  // 2. FDV / Liquidity Distortion
  if (fdvToLiquidity !== null) {
    if (fdvToLiquidity > 50) {
      riskFactors.push({
        id: 'fdv-distortion',
        label: 'Extreme FDV / Liquidity Imbalance',
        severity: 'CRITICAL',
        points: 22,
        metricValue: `${fdvToLiquidity.toFixed(1)}x`,
        explanation: 'Fully diluted valuation is over 50x pool depth — heavy overhang / exit-liquidity risk.',
      });
    } else if (fdvToLiquidity > 18) {
      riskFactors.push({
        id: 'elevated-fdv-ratio',
        label: 'Elevated FDV / Liquidity Ratio',
        severity: 'HIGH',
        points: 13,
        metricValue: `${fdvToLiquidity.toFixed(1)}x`,
        explanation: 'Valuation substantially outpaces on-chain liquidity backing.',
      });
    } else if (fdvToLiquidity > 8) {
      riskFactors.push({
        id: 'mild-fdv-ratio',
        label: 'Moderate FDV Multiple',
        severity: 'MEDIUM',
        points: 6,
        metricValue: `${fdvToLiquidity.toFixed(1)}x`,
        explanation: 'Typical speculative long-tail valuation-to-depth ratio.',
      });
    }
  }

  // 3. Wash-Trading / Bot Churn Heuristic
  if (totalTx24h >= 100 && txPerUniqueTrader24h > 14) {
    riskFactors.push({
      id: 'wash-churn',
      label: 'Automated Wash / Bot Loop Signature',
      severity: 'CRITICAL',
      points: 24,
      metricValue: `${txPerUniqueTrader24h.toFixed(1)} tx/trader`,
      explanation: 'High transaction-to-unique-wallet concentration signals wash volume or MEV ping-pong.',
    });
  } else if (totalTx24h >= 50 && txPerUniqueTrader24h > 6.5) {
    riskFactors.push({
      id: 'bot-heavy-flow',
      label: 'Elevated Bot / Repeat-Trader Flow',
      severity: 'HIGH',
      points: 14,
      metricValue: `${txPerUniqueTrader24h.toFixed(1)} tx/trader`,
      explanation: 'Repeat wallet activity significantly exceeds organic retail participation norms.',
    });
  } else if (pool.transactions.h24.uniqueTraders >= 250 && txPerUniqueTrader24h <= 4.5) {
    signals.push(`Broad organic wallet participation (${pool.transactions.h24.uniqueTraders.toLocaleString()} traders)`);
  }

  // 4. Volume-to-Liquidity Anomaly
  if (volumeToLiquidity > 60 && reserve < 100_000) {
    riskFactors.push({
      id: 'hyper-churn',
      label: 'Hyper-Velocity V/L Churn Anomaly',
      severity: 'HIGH',
      points: 15,
      metricValue: `${volumeToLiquidity.toFixed(1)}x`,
      explanation: '24h turnover exceeds 60x pool depth — extreme speculative rotation or artificial volume.',
    });
    signals.push(`Extreme turnover anomaly (${volumeToLiquidity.toFixed(1)}x V/L)`);
  } else if (volumeToLiquidity >= 5 && volumeToLiquidity <= 60) {
    signals.push(`High capital velocity (${volumeToLiquidity.toFixed(1)}x 24h V/L)`);
  }

  // 5. Pool Age / Rug Window
  if (pool.ageHours !== null) {
    if (pool.ageHours < 6) {
      riskFactors.push({
        id: 'ultra-fresh-pool',
        label: 'Ultra-Fresh Launch Window (<6h)',
        severity: 'HIGH',
        points: 16,
        metricValue: formatAge(pool.ageHours),
        explanation: 'Newly deployed Solana pool inside peak early-snipe and rug-pull hazard window.',
      });
    } else if (pool.ageHours < 48) {
      riskFactors.push({
        id: 'early-discovery',
        label: 'Early Discovery Pool (<48h)',
        severity: 'MEDIUM',
        points: 8,
        metricValue: formatAge(pool.ageHours),
        explanation: 'Pool still establishing holder distribution and persistent LP support.',
      });
    } else if (pool.ageHours > 24 * 30) {
      signals.push(`Seasoned pool maturity (${formatAge(pool.ageHours)})`);
    }
  }

  // 6. Order-Flow Sell Pressure / Price Whiplash / Listing Status
  if (totalTx1h >= 20 && buyRatio1h < 0.36) {
    riskFactors.push({
      id: 'sell-distribution',
      label: 'Active 1h Distribution / Sell Skew',
      severity: 'HIGH',
      points: 12,
      metricValue: `${(buyRatio1h * 100).toFixed(0)}% buys`,
      explanation: 'Short-term order flow is heavily skewed toward sellers over the last 60 minutes.',
    });
  } else if (totalTx1h >= 25 && buyRatio1h > 0.57) {
    signals.push(`Positive 1h buy skew (${(buyRatio1h * 100).toFixed(0)}% buys)`);
  }

  if (Math.abs(pool.priceChangePct.h1) > 35 || Math.abs(pool.priceChangePct.h24) > 250) {
    riskFactors.push({
      id: 'whiplash-vol',
      label: 'Parabolic / Whiplash Volatility',
      severity: 'MEDIUM',
      points: 8,
      metricValue: `1h ${formatPct(pool.priceChangePct.h1, 1)}`,
      explanation: 'Extreme intraday swing increases mean-reversion and liquidation risk.',
    });
  }

  if (!pool.baseToken.coingeckoCoinId) {
    riskFactors.push({
      id: 'unlisted-long-tail',
      label: 'Unverified On-Chain Long-Tail Mint',
      severity: 'LOW',
      points: 5,
      metricValue: 'On-Chain Only',
      explanation: 'Not yet indexed as a vetted CoinGecko main-catalog coin; verify mint authority before acting.',
    });
  } else {
    signals.push(`CoinGecko catalog-indexed (${pool.baseToken.coingeckoCoinId})`);
  }

  if (hourlyVelocityShare >= 2.2 && vol1h >= 15_000) {
    signals.push(`1h volume acceleration (${hourlyVelocityShare.toFixed(1)}x 24h hourly avg)`);
  }

  const rawRisk = riskFactors.reduce((sum, f) => sum + f.points, 0);
  const riskScore = clamp(Math.round(rawRisk), 5, 99);

  // Opportunity Score (rewards organic momentum, volume velocity, breadth, and healthy depth)
  let opp = 20;
  if (reserve >= 25_000) opp += 14;
  if (reserve >= 150_000) opp += 8;
  if (vol24h >= 100_000) opp += 12;
  if (vol24h >= 1_000_000) opp += 10;
  if (hourlyVelocityShare >= 1.5) opp += clamp(Math.round(hourlyVelocityShare * 4), 4, 16);
  if (buyRatio1h >= 0.52) opp += clamp(Math.round((buyRatio1h - 0.5) * 60), 2, 12);
  if (pool.transactions.h24.uniqueTraders >= 200) opp += 10;
  if (pool.priceChangePct.h1 > 2 && pool.priceChangePct.h1 < 60) opp += 8;
  // Penalize opportunity when severe wash/rug risk dominates
  if (riskScore >= 70) opp -= 28;
  else if (riskScore >= 52) opp -= 12;
  const opportunityScore = clamp(Math.round(opp), 5, 98);

  let verdict: AgentVerdict = 'HIGH_VELOCITY_WATCH';
  if (riskScore >= 68) {
    verdict = 'WASH_OR_RUG_ALERT';
  } else if (riskScore >= 48) {
    verdict = 'ELEVATED_RISK';
  } else if (pool.baseToken.coingeckoCoinId && reserve >= 250_000 && riskScore <= 26) {
    verdict = 'ESTABLISHED_CORE';
  } else if (opportunityScore >= 68 && riskScore < 48) {
    verdict = 'ALPHA_BREAKOUT';
  } else {
    verdict = 'HIGH_VELOCITY_WATCH';
  }

  return {
    ...pool,
    riskScore,
    opportunityScore,
    verdict,
    metrics: {
      volumeToLiquidity,
      fdvToLiquidity,
      txPerUniqueTrader24h,
      buyRatio24h,
      buyRatio1h,
      hourlyVelocityShare,
      totalTx24h,
    },
    riskFactors: riskFactors.sort((a, b) => b.points - a.points),
    signals: signals.slice(0, 4),
  };
}

export function analyzeOhlcvCandles(candles: OhlcvCandle[]): OhlcvDiagnostics | null {
  if (candles.length < 3) return null;

  let highUsd = -Infinity;
  let lowUsd = Infinity;
  let weightedPriceSum = 0;
  let totalVolume = 0;
  let runningPeak = -Infinity;
  let maxDrawdownPct = 0;

  const logReturns: number[] = [];
  const ranges: number[] = [];

  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    if (c.high > highUsd) highUsd = c.high;
    if (c.low < lowUsd) lowUsd = c.low;

    const typical = (c.high + c.low + c.close) / 3;
    weightedPriceSum += typical * Math.max(c.volume, 0);
    totalVolume += Math.max(c.volume, 0);

    if (c.high > runningPeak) runningPeak = c.high;
    if (runningPeak > 0) {
      const dd = ((runningPeak - c.low) / runningPeak) * 100;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;
    }

    if (c.open > 0) {
      ranges.push((c.high - c.low) / c.open);
    }

    if (i > 0 && candles[i - 1].close > 0 && c.close > 0) {
      logReturns.push(Math.log(c.close / candles[i - 1].close));
    }
  }

  const lastClose = candles[candles.length - 1].close;
  const firstOpen = candles[0].open;
  const vwapProxyUsd = totalVolume > 0 ? weightedPriceSum / totalVolume : lastClose;
  const priceVsVwapPct = vwapProxyUsd > 0 ? ((lastClose - vwapProxyUsd) / vwapProxyUsd) * 100 : 0;

  const meanRet = logReturns.length > 0 ? logReturns.reduce((a, b) => a + b, 0) / logReturns.length : 0;
  const variance =
    logReturns.length > 1
      ? logReturns.reduce((acc, r) => acc + (r - meanRet) ** 2, 0) / (logReturns.length - 1)
      : 0;
  const hourlyVolatilityPct = Math.sqrt(variance) * 100;

  const recentRanges = ranges.slice(-6);
  const earlierRanges = ranges.slice(0, Math.max(1, ranges.length - 6));
  const avgRecent = recentRanges.reduce((a, b) => a + b, 0) / Math.max(1, recentRanges.length);
  const avgEarlier = earlierRanges.reduce((a, b) => a + b, 0) / Math.max(1, earlierRanges.length);
  const rangeExpansionRatio = avgEarlier > 0 ? avgRecent / avgEarlier : 1;

  const windowReturnPct = firstOpen > 0 ? ((lastClose - firstOpen) / firstOpen) * 100 : 0;
  let trendBias: OhlcvDiagnostics['trendBias'] = 'CONSOLIDATION';
  if (hourlyVolatilityPct > 12 || maxDrawdownPct > 45) {
    trendBias = 'VOLATILE_WHIPSAW';
  } else if (windowReturnPct > 5 && priceVsVwapPct >= 0) {
    trendBias = 'ACCUMULATION';
  } else if (windowReturnPct < -5 && priceVsVwapPct < 0) {
    trendBias = 'DISTRIBUTION';
  }

  return {
    candleCount: candles.length,
    highUsd,
    lowUsd,
    vwapProxyUsd,
    priceVsVwapPct,
    maxDrawdownPct,
    hourlyVolatilityPct,
    rangeExpansionRatio,
    trendBias,
  };
}

function computeLogReturns(series: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < series.length; i += 1) {
    if (series[i - 1] > 0 && series[i] > 0) {
      out.push(Math.log(series[i] / series[i - 1]));
    }
  }
  return out;
}

function pearsonCorrelation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 6) return 0;
  const x = a.slice(a.length - n);
  const y = b.slice(b.length - n);

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += x[i];
    sumY += y[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }

  const denom = Math.sqrt(varX * varY);
  if (denom === 0) return 0;
  return clamp(cov / denom, -1, 1);
}

function computeBeta(assetReturns: number[], benchmarkReturns: number[]): number {
  const n = Math.min(assetReturns.length, benchmarkReturns.length);
  if (n < 6) return 0;
  const x = benchmarkReturns.slice(benchmarkReturns.length - n);
  const y = assetReturns.slice(assetReturns.length - n);
  const meanX = x.reduce((s, v) => s + v, 0) / n;
  const meanY = y.reduce((s, v) => s + v, 0) / n;

  let cov = 0;
  let varX = 0;
  for (let i = 0; i < n; i += 1) {
    cov += (x[i] - meanX) * (y[i] - meanY);
    varX += (x[i] - meanX) ** 2;
  }
  return varX > 0 ? cov / varX : 0;
}

function computeAnnualizedHourlyVol(returns: number[]): number {
  if (returns.length < 4) return 0;
  const mean = returns.reduce((s, v) => s + v, 0) / returns.length;
  const variance = returns.reduce((s, v) => s + (v - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance) * Math.sqrt(24 * 365) * 100;
}

export function buildCrossAssetRegime(
  crypto: CrossAssetMarket[],
  stocks: CrossAssetMarket[],
  gold: CrossAssetMarket[],
  trendingRwas: TrendingRwaAsset[],
  global: GlobalMarketSummary | null,
): CrossAssetRegimeAnalysis {
  const selectedCrypto = crypto.slice(0, 4);
  // Prefer distinct underlying equity issuers (favoring Solana xStocks when both xStock & bStock exist)
  const seenStem = new Set<string>();
  const prioritizedStocks = [...stocks].sort((a, b) => {
    const aX = a.id.includes('xstock') ? 1 : 0;
    const bX = b.id.includes('xstock') ? 1 : 0;
    return bX - aX;
  });
  const selectedStocks: CrossAssetMarket[] = [];
  for (const s of prioritizedStocks) {
    const stem = s.symbol.replace(/[XB]$/, '');
    if (seenStem.has(stem)) continue;
    seenStem.add(stem);
    selectedStocks.push(s);
    if (selectedStocks.length >= 4) break;
  }
  const selectedGold = gold.slice(0, 2);

  const combined = [...selectedCrypto, ...selectedStocks, ...selectedGold].filter(
    (a) => a.sparkline7d.length >= 12,
  );

  const returnMap = new Map<string, number[]>();
  for (const asset of combined) {
    returnMap.set(asset.id, computeLogReturns(asset.sparkline7d));
  }

  const solAsset = combined.find((a) => a.id === 'solana') ?? combined[0];
  const solReturns = solAsset ? returnMap.get(solAsset.id) ?? [] : [];

  const enrichedAssets = combined.map((asset) => {
    const rets = returnMap.get(asset.id) ?? [];
    return {
      ...asset,
      realizedVolAnnualizedPct: Number(computeAnnualizedHourlyVol(rets).toFixed(1)),
      betaVsSol: Number(computeBeta(rets, solReturns).toFixed(2)),
    };
  });

  const matrixLabels = enrichedAssets.map((a) => a.symbol);
  const correlationMatrix: number[][] = enrichedAssets.map((rowAsset, rIdx) => {
    const rRets = returnMap.get(rowAsset.id) ?? [];
    return enrichedAssets.map((colAsset, cIdx) => {
      if (rIdx === cIdx) return 1;
      const cRets = returnMap.get(colAsset.id) ?? [];
      return Number(pearsonCorrelation(rRets, cRets).toFixed(2));
    });
  });

  const cryptoStockCorrs: number[] = [];
  const cryptoGoldCorrs: number[] = [];

  for (let i = 0; i < enrichedAssets.length; i += 1) {
    for (let j = 0; j < enrichedAssets.length; j += 1) {
      if (enrichedAssets[i].assetClass === 'CRYPTO' && enrichedAssets[j].assetClass === 'TOKENIZED_STOCK') {
        cryptoStockCorrs.push(correlationMatrix[i][j]);
      }
      if (enrichedAssets[i].assetClass === 'CRYPTO' && enrichedAssets[j].assetClass === 'TOKENIZED_GOLD') {
        cryptoGoldCorrs.push(correlationMatrix[i][j]);
      }
    }
  }

  const avgCryptoStockCorr =
    cryptoStockCorrs.length > 0
      ? Number((cryptoStockCorrs.reduce((s, v) => s + v, 0) / cryptoStockCorrs.length).toFixed(2))
      : 0;
  const avgCryptoGoldCorr =
    cryptoGoldCorrs.length > 0
      ? Number((cryptoGoldCorrs.reduce((s, v) => s + v, 0) / cryptoGoldCorrs.length).toFixed(2))
      : 0;

  const avgGold24h =
    selectedGold.length > 0
      ? selectedGold.reduce((s, a) => s + a.priceChange24h, 0) / selectedGold.length
      : 0;
  const sol24h = solAsset?.priceChange24h ?? 0;

  let regimeLabel: CrossAssetRegimeAnalysis['regimeLabel'] = 'CROSS_ASSET_DISPERSION';
  let regimeSummary =
    'Crypto, tokenized equities, and gold show mixed dispersion — stock-picking and pool-level microstructure dominate macro beta.';

  if (avgCryptoStockCorr >= 0.42) {
    regimeLabel = 'EQUITY_BETA_COUPLED';
    regimeSummary = `Solana & major crypto are tightly coupled with tokenized equities (avg r=${avgCryptoStockCorr.toFixed(2)}). Watch NVDA/equity risk sentiment before sizing long-tail Solana exposure.`;
  } else if (avgGold24h > 0.8 && sol24h < -1.5) {
    regimeLabel = 'GOLD_SAFE_HAVEN_ROTATION';
    regimeSummary = `Defensive rotation into tokenized gold (${formatPct(avgGold24h)}) while SOL lags (${formatPct(sol24h)}). Tighten liquidity filters and avoid thin long-tail pools.`;
  } else if (Math.abs(avgCryptoStockCorr) < 0.25) {
    regimeLabel = 'CRYPTO_DECOUPLED_ALPHA';
    regimeSummary = `Crypto has decoupled from tokenized equities (avg r=${avgCryptoStockCorr.toFixed(2)}) and gold (avg r=${avgCryptoGoldCorr.toFixed(2)}). Idiosyncratic Solana on-chain catalysts drive returns.`;
  }

  return {
    assets: enrichedAssets,
    matrixLabels,
    correlationMatrix,
    avgCryptoStockCorr,
    avgCryptoGoldCorr,
    regimeLabel,
    regimeSummary,
    trendingRwas,
    global,
    computedAt: new Date().toISOString(),
  };
}
