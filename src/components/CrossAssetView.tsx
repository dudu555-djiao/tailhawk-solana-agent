import React, { useState } from 'react';
import { Activity, Globe, Layers, TrendingUp } from 'lucide-react';
import { formatPct, formatPrice, formatUsd } from '../core/quantEngine';
import type { AssetClass, CrossAssetRegimeAnalysis } from '../core/types';
import { SparklineSvg } from './Charts';

function corrCellStyle(val: number): string {
  if (val >= 0.75) return 'bg-emerald-500/45 text-emerald-100 border-emerald-400/30';
  if (val >= 0.45) return 'bg-emerald-500/25 text-emerald-200 border-emerald-500/20';
  if (val >= 0.15) return 'bg-emerald-500/12 text-emerald-300/90 border-slate-800';
  if (val > -0.15) return 'bg-slate-900/90 text-slate-400 border-slate-800';
  if (val > -0.45) return 'bg-rose-500/15 text-rose-300 border-rose-500/20';
  return 'bg-rose-500/35 text-rose-100 border-rose-400/30';
}

function classBadge(assetClass: AssetClass): { label: string; style: string } {
  switch (assetClass) {
    case 'CRYPTO':
      return { label: 'CRYPTO', style: 'border-violet-500/35 bg-violet-500/15 text-violet-300' };
    case 'TOKENIZED_STOCK':
      return { label: 'TOKENIZED STOCK', style: 'border-sky-500/35 bg-sky-500/15 text-sky-300' };
    case 'TOKENIZED_GOLD':
      return { label: 'TOKENIZED GOLD', style: 'border-amber-500/35 bg-amber-500/15 text-amber-300' };
  }
}

export const CrossAssetView: React.FC<{
  regime: CrossAssetRegimeAnalysis;
}> = ({ regime }) => {
  const [hoveredPair, setHoveredPair] = useState<{ r: number; c: number; val: number } | null>(null);

  return (
    <div className="space-y-6">
      {/* Macro Regime Banner */}
      <div className="terminal-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-300">
                <Activity className="h-3.5 w-3.5" />
                REGIME: {regime.regimeLabel}
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                168h Hourly Log-Return Matrix • Data by CoinGecko API
              </span>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-200">{regime.regimeSummary}</p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Crypto ↔ Stocks</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-sky-300">
                r = {regime.avgCryptoStockCorr.toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Crypto ↔ Gold</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-300">
                r = {regime.avgCryptoGoldCorr.toFixed(2)}
              </div>
            </div>
            {regime.global ? (
              <div className="col-span-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 sm:col-span-1">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Global MCap</div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                  {formatUsd(regime.global.totalMarketCapUsd)}
                </div>
                <div
                  className={`font-mono text-[10px] ${
                    regime.global.marketCapChange24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatPct(regime.global.marketCapChange24hPct)} 24h • BTC {regime.global.btcDominancePct.toFixed(1)}%
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Correlation Heatmap + Trending RWAs */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="terminal-panel rounded-2xl p-5 xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 font-mono text-sm font-semibold text-white">
                <Layers className="h-4 w-4 text-emerald-400" />
                Cross-Asset Pearson Correlation Heatmap (7d Hourly Returns)
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Measures live co-movement across Solana crypto, tokenized equities (xStocks/bStocks), and tokenized gold.
              </p>
            </div>
            {hoveredPair ? (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs text-emerald-200">
                {regime.matrixLabels[hoveredPair.r]} ↔ {regime.matrixLabels[hoveredPair.c]}:{' '}
                <strong>{hoveredPair.val.toFixed(2)}</strong>
              </div>
            ) : null}
          </div>

          {regime.matrixLabels.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
              Cross-asset sparklines temporarily unavailable. Click refresh to retry CoinGecko API.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-1 font-mono text-[11px]">
                <thead>
                  <tr>
                    <th className="p-1 text-left text-slate-500">Asset</th>
                    {regime.matrixLabels.map((lbl) => (
                      <th key={lbl} className="p-1 text-center font-semibold text-slate-300">
                        {lbl}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {regime.correlationMatrix.map((row, rIdx) => (
                    <tr key={regime.matrixLabels[rIdx]}>
                      <td className="whitespace-nowrap pr-2 font-semibold text-slate-200">
                        {regime.matrixLabels[rIdx]}
                      </td>
                      {row.map((val, cIdx) => (
                        <td
                          key={`${rIdx}-${cIdx}`}
                          onMouseEnter={() => setHoveredPair({ r: rIdx, c: cIdx, val })}
                          onMouseLeave={() => setHoveredPair(null)}
                          className={`cursor-default rounded border px-1.5 py-2 text-center tabular-nums transition ${
                            rIdx === cIdx
                              ? 'border-slate-700 bg-slate-800/80 font-bold text-slate-200'
                              : corrCellStyle(val)
                          }`}
                        >
                          {val.toFixed(2)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Live CoinGecko Trending RWAs (Benchmark vs Spot Spread) */}
        <div className="terminal-panel rounded-2xl p-5 xl:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="flex items-center gap-2 font-mono text-sm font-semibold text-white">
                <Globe className="h-4 w-4 text-amber-400" />
                CoinGecko Live Trending RWAs & Spreads
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Real-time TradFi benchmark vs on-chain tokenized spot spread (basis points).
              </p>
            </div>
          </div>

          {regime.trendingRwas.length === 0 ? (
            <p className="text-xs text-slate-400">No trending RWA quotes returned in this cycle.</p>
          ) : (
            <div className="space-y-2.5">
              {regime.trendingRwas.slice(0, 7).map((rwa) => {
                const spreadColor =
                  rwa.spreadBps === null
                    ? 'text-slate-400'
                    : Math.abs(rwa.spreadBps) > 100
                      ? 'text-amber-300'
                      : 'text-emerald-300';
                return (
                  <div
                    key={rwa.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/50 px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      {rwa.thumb ? (
                        <img
                          src={rwa.thumb}
                          alt={rwa.symbol}
                          className="h-7 w-7 rounded-full border border-slate-700 bg-slate-950 object-cover"
                        />
                      ) : null}
                      <div>
                        <div className="text-xs font-semibold text-white">
                          {rwa.name}{' '}
                          <span className="font-mono text-[10px] text-slate-400">({rwa.symbol})</span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          Bench {formatPrice(rwa.benchmarkPrice)} → Spot {formatPrice(rwa.spotPrice)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className={`text-xs font-semibold tabular-nums ${spreadColor}`}>
                        {rwa.spreadBps !== null ? `${rwa.spreadBps > 0 ? '+' : ''}${rwa.spreadBps.toFixed(1)} bps` : 'N/A'}
                      </div>
                      <div
                        className={`text-[10px] tabular-nums ${
                          (rwa.priceChange24h ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatPct(rwa.priceChange24h)} 24h
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Asset Benchmark Cards */}
      <div className="terminal-panel rounded-2xl p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-mono text-sm font-semibold text-white">
            <TrendingUp className="h-4 w-4 text-sky-400" />
            Live Multi-Asset Benchmark Universe (Crypto × Tokenized Stocks × Tokenized Gold)
          </h3>
          <span className="font-mono text-[11px] text-slate-500">Data by CoinGecko API</span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {regime.assets.map((asset) => {
            const badge = classBadge(asset.assetClass);
            const positive = asset.priceChange7d >= 0;
            return (
              <div
                key={asset.id}
                className="rounded-xl border border-slate-800/90 bg-slate-950/70 p-3.5 transition hover:border-slate-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {asset.image ? (
                      <img src={asset.image} alt={asset.symbol} className="h-6 w-6 rounded-full" />
                    ) : null}
                    <div>
                      <div className="font-mono text-xs font-bold text-white">{asset.symbol}</div>
                      <div className="max-w-[115px] truncate text-[10px] text-slate-400">{asset.name}</div>
                    </div>
                  </div>
                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[9px] ${badge.style}`}>
                    {badge.label}
                  </span>
                </div>

                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <div className="font-mono text-base font-semibold tabular-nums text-white">
                      {formatPrice(asset.currentPrice)}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px]">
                      <span className={asset.priceChange24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        24h {formatPct(asset.priceChange24h, 1)}
                      </span>
                      <span className={positive ? 'text-emerald-300/80' : 'text-rose-300/80'}>
                        7d {formatPct(asset.priceChange7d, 1)}
                      </span>
                    </div>
                  </div>
                  <SparklineSvg data={asset.sparkline7d} positive={positive} width={86} height={30} />
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/80 pt-2 font-mono text-[10px] text-slate-400">
                  <span>Ann. Vol: <strong className="text-slate-200">{asset.realizedVolAnnualizedPct}%</strong></span>
                  <span>β vs SOL: <strong className="text-violet-300">{asset.betaVsSol.toFixed(2)}</strong></span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
