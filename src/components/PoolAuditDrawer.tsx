import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { formatAge, formatPct, formatPrice, formatUsd } from '../core/quantEngine';
import type { AgentVerdict, PoolAuditResult, RiskSeverity } from '../core/types';
import { OhlcvCandleChart, RiskGauge } from './Charts';

export function verdictStyles(verdict: AgentVerdict): { badge: string; label: string } {
  switch (verdict) {
    case 'ALPHA_BREAKOUT':
      return {
        badge: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
        label: 'ALPHA BREAKOUT',
      };
    case 'ESTABLISHED_CORE':
      return {
        badge: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
        label: 'ESTABLISHED CORE',
      };
    case 'HIGH_VELOCITY_WATCH':
      return {
        badge: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
        label: 'VELOCITY WATCH',
      };
    case 'ELEVATED_RISK':
      return {
        badge: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
        label: 'ELEVATED RISK',
      };
    case 'WASH_OR_RUG_ALERT':
      return {
        badge: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
        label: 'WASH / RUG ALERT',
      };
  }
}

function severityStyles(sev: RiskSeverity): string {
  switch (sev) {
    case 'CRITICAL':
      return 'border-rose-500/40 bg-rose-500/12 text-rose-300';
    case 'HIGH':
      return 'border-amber-500/40 bg-amber-500/12 text-amber-300';
    case 'MEDIUM':
      return 'border-yellow-500/30 bg-yellow-500/10 text-yellow-200';
    default:
      return 'border-slate-700 bg-slate-800/70 text-slate-300';
  }
}

export const PoolAuditPanel: React.FC<{
  audit: PoolAuditResult | null;
  loading?: boolean;
  onClose?: () => void;
  compact?: boolean;
}> = ({ audit, loading = false, onClose, compact = false }) => {
  const [copiedAddr, setCopiedAddr] = useState(false);

  if (loading) {
    return (
      <div className="terminal-panel flex min-h-[340px] flex-col items-center justify-center rounded-2xl p-8 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
        <p className="mt-3 font-mono text-xs text-slate-300">
          Fetching live 48h Solana OHLCV & running 6-factor microstructure audit...
        </p>
        <p className="mt-1 text-[11px] text-slate-500">Data by CoinGecko API</p>
      </div>
    );
  }

  if (!audit) {
    return (
      <div className="terminal-panel flex min-h-[280px] flex-col items-center justify-center rounded-2xl p-8 text-center text-sm text-slate-400">
        Select any Solana pool to inspect live OHLCV candles and autonomous rug/wash-trading diagnostics.
      </div>
    );
  }

  const { pool, candles, ohlcvDiagnostics, executiveSummary, markdownReport } = audit;
  const vStyle = verdictStyles(pool.verdict);

  const handleCopyAddress = () => {
    void navigator.clipboard.writeText(pool.address);
    setCopiedAddr(true);
    setTimeout(() => setCopiedAddr(false), 1800);
  };

  const handleDownloadMd = () => {
    const blob = new Blob([markdownReport], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tailhawk-audit-${pool.baseToken.symbol.toLowerCase().replace(/[^a-z0-9]/g, '') || 'pool'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="terminal-panel rounded-2xl p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/90 pb-4">
        <div className="flex items-start gap-3">
          {pool.baseToken.imageUrl ? (
            <img
              src={pool.baseToken.imageUrl}
              alt={pool.baseToken.symbol}
              className="h-10 w-10 rounded-xl border border-slate-700/80 bg-slate-900 object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 font-mono text-xs font-bold text-emerald-300">
              {pool.baseToken.symbol.slice(0, 3)}
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold tracking-tight text-white">{pool.name}</h3>
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${vStyle.badge}`}
              >
                {vStyle.label}
              </span>
              <span className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 font-mono text-[10px] uppercase text-slate-300">
                {pool.dexName}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
              <span>{pool.address.slice(0, 8)}...{pool.address.slice(-6)}</span>
              <button
                onClick={handleCopyAddress}
                className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-900/90 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300"
              >
                {copiedAddr ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copiedAddr ? 'Copied' : 'Copy Pool'}
              </button>
              <a
                href={`https://www.geckoterminal.com/solana/pools/${pool.address}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-emerald-400/90 hover:text-emerald-300"
              >
                GeckoTerminal <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href={`https://solscan.io/token/${pool.baseToken.address}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-violet-400/90 hover:text-violet-300"
              >
                Solscan <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <RiskGauge score={pool.riskScore} label="Risk Score" />
          <RiskGauge score={pool.opportunityScore} label="Opportunity" invertColors />
          <div className="flex flex-col gap-1.5">
            <button
              onClick={handleDownloadMd}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
            >
              <Download className="h-3.5 w-3.5" />
              Audit .md
            </button>
            {onClose ? (
              <button
                onClick={onClose}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" /> Close
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Executive Summary */}
      <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
        <div className="mb-1 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            <Sparkles className="h-3.5 w-3.5" /> Autonomous Agent Verdict
          </span>
          <span className="font-mono text-[10px] text-slate-500">Data by CoinGecko API</span>
        </div>
        <p className="text-xs leading-relaxed text-slate-200">{executiveSummary}</p>
      </div>

      {/* Telemetry Strip */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Spot Price', val: formatPrice(pool.priceUsd), sub: `1h ${formatPct(pool.priceChangePct.h1, 1)}` },
          { label: 'Liquidity', val: formatUsd(pool.reserveUsd), sub: `Age ${formatAge(pool.ageHours)}` },
          { label: '24h Volume', val: formatUsd(pool.volumeUsd.h24), sub: `V/L ${pool.metrics.volumeToLiquidity.toFixed(1)}x` },
          { label: 'FDV', val: formatUsd(pool.fdvUsd), sub: pool.metrics.fdvToLiquidity ? `FDV/Liq ${pool.metrics.fdvToLiquidity.toFixed(1)}x` : 'N/A' },
          {
            label: 'Tx / Trader',
            val: `${pool.metrics.txPerUniqueTrader24h.toFixed(1)}x`,
            sub: `${pool.transactions.h24.uniqueTraders.toLocaleString()} wallets`,
          },
          {
            label: '1h Buy Skew',
            val: `${(pool.metrics.buyRatio1h * 100).toFixed(0)}%`,
            sub: `24h ${(pool.metrics.buyRatio24h * 100).toFixed(0)}% buys`,
          },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">{item.label}</div>
            <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">{item.val}</div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400">{item.sub}</div>
          </div>
        ))}
      </div>

      {/* Live Hourly OHLCV Chart */}
      <div className="mt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-slate-200">
            Live 48h Hourly OHLCV Microstructure
          </span>
          {ohlcvDiagnostics ? (
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
              <span className="rounded bg-slate-900 px-2 py-0.5 text-slate-300">
                Bias: <strong className="text-emerald-300">{ohlcvDiagnostics.trendBias}</strong>
              </span>
              <span className="text-slate-400">
                Max DD: <strong className="text-rose-300">-{ohlcvDiagnostics.maxDrawdownPct.toFixed(1)}%</strong>
              </span>
              <span className="text-slate-400">
                Hrly Vol: <strong className="text-slate-200">{ohlcvDiagnostics.hourlyVolatilityPct.toFixed(1)}%</strong>
              </span>
              <span className="text-slate-400">
                Range Exp: <strong className="text-sky-300">{ohlcvDiagnostics.rangeExpansionRatio.toFixed(2)}x</strong>
              </span>
            </div>
          ) : null}
        </div>
        <OhlcvCandleChart candles={candles} vwapProxyUsd={ohlcvDiagnostics?.vwapProxyUsd} />
      </div>

      {/* Risk Factors & Constructive Signals */}
      <div className={`mt-4 grid gap-4 ${compact ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
        <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-3.5">
          <div className="mb-2.5 flex items-center gap-1.5 font-mono text-xs font-semibold text-rose-300">
            <ShieldAlert className="h-4 w-4" />
            Microstructure Risk Factors ({pool.riskFactors.length})
          </div>
          {pool.riskFactors.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-emerald-300">
              <ShieldCheck className="h-4 w-4" /> No critical risk flags triggered.
            </div>
          ) : (
            <div className="space-y-2">
              {pool.riskFactors.map((f) => (
                <div
                  key={f.id}
                  className="rounded-lg border border-slate-800/80 bg-slate-900/60 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-100">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                      {f.label}
                    </span>
                    <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${severityStyles(f.severity)}`}>
                      {f.severity} +{f.points}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>{f.explanation}</span>
                    <span className="shrink-0 font-mono text-slate-200">{f.metricValue}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-3.5">
          <div className="mb-2.5 flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            Constructive Signals & Order Flow
          </div>
          {pool.signals.length === 0 ? (
            <p className="text-xs text-slate-400">No organic strength signals detected in current window.</p>
          ) : (
            <ul className="space-y-2 text-xs text-slate-200">
              {pool.signals.map((sig) => (
                <li
                  key={sig}
                  className="flex items-start gap-2 rounded-lg border border-emerald-500/15 bg-emerald-500/5 px-2.5 py-2"
                >
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                  <span>{sig}</span>
                </li>
              ))}
            </ul>
          )}

          {/* 5m / 1h / 24h Buy vs Sell visual bars */}
          <div className="mt-4 space-y-2.5 border-t border-slate-800/80 pt-3">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Order-Flow Pressure (Buys vs Sells)
            </div>
            {(
              [
                ['5m Window', pool.transactions.m5],
                ['1h Window', pool.transactions.h1],
                ['24h Window', pool.transactions.h24],
              ] as const
            ).map(([label, stats]) => {
              const tot = stats.buys + stats.sells;
              const buyPct = tot > 0 ? (stats.buys / tot) * 100 : 50;
              return (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between font-mono text-[10px] text-slate-400">
                    <span>{label}</span>
                    <span>
                      <span className="text-emerald-400">{stats.buys.toLocaleString()}B</span> /{' '}
                      <span className="text-rose-400">{stats.sells.toLocaleString()}S</span> ({stats.uniqueTraders.toLocaleString()} traders)
                    </span>
                  </div>
                  <div className="flex h-1.5 overflow-hidden rounded-full bg-rose-500/35">
                    <div className="bg-emerald-400" style={{ width: `${buyPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
