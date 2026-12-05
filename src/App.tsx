import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowUpDown,
  Bot,
  CheckCircle2,
  Cpu,
  FileText,
  Layers,
  Loader2,
  Radar,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import { BriefStudioView } from './components/BriefStudioView';
import { CrossAssetView } from './components/CrossAssetView';
import { McpPlaygroundView } from './components/McpPlaygroundView';
import { PoolAuditPanel, verdictStyles } from './components/PoolAuditDrawer';
import { TailhawkAgent } from './core/agentEngine';
import { CoinGeckoLongTailClient } from './core/coingeckoClient';
import { formatAge, formatPct, formatPrice, formatUsd, scoreSolanaPool } from './core/quantEngine';
import type {
  AgentTraceStep,
  AgentVerdict,
  ApiTelemetry,
  ApiTier,
  AutonomousSweepResult,
  PoolAuditResult,
  ScoredSolanaPool,
} from './core/types';

type TabId = 'mission' | 'radar' | 'cross-asset' | 'briefs' | 'mcp';
type FeedFilter = 'all' | 'trending' | 'new' | 'top';
type SortField = 'opportunity' | 'risk' | 'volume' | 'liquidity' | 'vl' | 'change1h';

export function App() {
  const clientRef = useRef<CoinGeckoLongTailClient>(new CoinGeckoLongTailClient());
  const agentRef = useRef<TailhawkAgent>(new TailhawkAgent(clientRef.current));

  const [activeTab, setActiveTab] = useState<TabId>('mission');
  const [sweep, setSweep] = useState<AutonomousSweepResult | null>(null);
  const [trace, setTrace] = useState<AgentTraceStep[]>([]);
  const [isSweeping, setIsSweeping] = useState(false);
  const [sweepError, setSweepError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<ApiTelemetry>(() => clientRef.current.getTelemetry());

  // Radar state
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [verdictFilter, setVerdictFilter] = useState<AgentVerdict | 'ALL'>('ALL');
  const [sortBy, setSortBy] = useState<SortField>('opportunity');
  const [searchInput, setSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState<ScoredSolanaPool[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  // Pool deep audit state
  const [selectedAudit, setSelectedAudit] = useState<PoolAuditResult | null>(null);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const runSweep = useCallback(async (forceFresh = false) => {
    setIsSweeping(true);
    setSweepError(null);
    if (forceFresh) {
      clientRef.current.clearCache();
    }
    try {
      const result = await agentRef.current.runAutonomousSweep((steps) => {
        setTrace(steps);
        setTelemetry(clientRef.current.getTelemetry());
      });
      setSweep(result);
      setSelectedAudit(result.focusAudit);
      setTelemetry(clientRef.current.getTelemetry());
    } catch (err) {
      setSweepError(err instanceof Error ? err.message : 'Failed to complete CoinGecko live sweep');
    } finally {
      setIsSweeping(false);
    }
  }, []);

  useEffect(() => {
    void runSweep(false);
  }, [runSweep]);

  const handleInspectPool = async (pool: ScoredSolanaPool) => {
    setLoadingAudit(true);
    try {
      const audit = await agentRef.current.auditPool(pool);
      setSelectedAudit(audit);
      setTelemetry(clientRef.current.getTelemetry());
    } finally {
      setLoadingAudit(false);
    }
  };

  const handleLiveSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setIsSearching(true);
    try {
      const raw = await clientRef.current.searchSolanaPools(q);
      setSearchResults(raw.map(scoreSolanaPool));
      setTelemetry(clientRef.current.getTelemetry());
    } finally {
      setIsSearching(false);
    }
  };

  const handleConfigureApi = (apiKey: string, tier: ApiTier) => {
    clientRef.current.configure({ apiKey: apiKey || undefined, tier });
    clientRef.current.clearCache();
    setTelemetry(clientRef.current.getTelemetry());
  };

  const displayedPools = useMemo(() => {
    let base: ScoredSolanaPool[] = [];
    if (searchResults !== null) {
      base = searchResults;
    } else if (sweep) {
      if (feedFilter === 'trending') base = sweep.trendingPools;
      else if (feedFilter === 'new') base = sweep.newPools;
      else if (feedFilter === 'top') base = sweep.topPools;
      else base = sweep.pools;
    }

    const filtered =
      verdictFilter === 'ALL' ? base : base.filter((p) => p.verdict === verdictFilter);

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'risk':
          return b.riskScore - a.riskScore;
        case 'volume':
          return b.volumeUsd.h24 - a.volumeUsd.h24;
        case 'liquidity':
          return b.reserveUsd - a.reserveUsd;
        case 'vl':
          return b.metrics.volumeToLiquidity - a.metrics.volumeToLiquidity;
        case 'change1h':
          return b.priceChangePct.h1 - a.priceChangePct.h1;
        case 'opportunity':
        default:
          return b.opportunityScore - a.opportunityScore;
      }
    });
  }, [sweep, searchResults, feedFilter, verdictFilter, sortBy]);

  const solBenchmark = sweep?.crossAsset.assets.find((a) => a.id === 'solana');
  const alphaPools = useMemo(
    () =>
      (sweep?.pools ?? [])
        .filter((p) => p.verdict === 'ALPHA_BREAKOUT' || p.verdict === 'HIGH_VELOCITY_WATCH')
        .sort((a, b) => b.opportunityScore - a.opportunityScore)
        .slice(0, 5),
    [sweep],
  );
  const alertPools = useMemo(
    () =>
      (sweep?.pools ?? [])
        .filter((p) => p.riskScore >= 55)
        .sort((a, b) => b.riskScore - a.riskScore)
        .slice(0, 5),
    [sweep],
  );

  return (
    <div className="flex min-h-screen flex-col">
      {/* Persistent Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#06090d]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 shadow-inner shadow-emerald-500/20">
              <Bot className="h-5 w-5 text-emerald-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-base font-bold tracking-tight text-white">
                  TAILHAWK
                </span>
                <span className="rounded border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-violet-300">
                  Solana AI Agent
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                Autonomous Long-Tail Surveillance, Rug Auditing &amp; Cross-Asset Research
              </div>
            </div>
          </div>

          {/* Right Controls + Mandatory CoinGecko Attribution Badge */}
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 font-mono text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              Data by CoinGecko API
            </a>

            <button
              onClick={() => void runSweep(true)}
              disabled={isSweeping}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs font-medium text-slate-100 transition hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSweeping ? 'animate-spin text-emerald-400' : ''}`} />
              {isSweeping ? 'Sweeping...' : 'Run Sweep'}
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="mx-auto flex max-w-[1440px] gap-1 overflow-x-auto px-4 pb-2 sm:px-6">
          {(
            [
              { id: 'mission', label: 'Mission Control', icon: Cpu },
              { id: 'radar', label: 'Long-Tail Radar', icon: Radar },
              { id: 'cross-asset', label: 'Cross-Asset & RWAs', icon: Layers },
              { id: 'briefs', label: 'Research Briefs', icon: FileText },
              { id: 'mcp', label: 'MCP & Agent Ops', icon: Terminal },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition ${
                  active
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-transparent text-slate-400 hover:bg-slate-900/80 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        {sweepError ? (
          <div className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
            <div className="flex items-center gap-2">
              <AlertOctagon className="h-4 w-4 shrink-0 text-rose-400" />
              <span>Live API notice: {sweepError}. Public endpoints are rate-limited — click retry.</span>
            </div>
            <button
              onClick={() => void runSweep(false)}
              className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1 font-mono text-xs font-semibold hover:bg-rose-500/30"
            >
              Retry
            </button>
          </div>
        ) : null}

        {/* KPI Telemetry Strip (visible on Mission Control & Radar) */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="terminal-panel rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Solana (SOL)</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
              {solBenchmark ? formatPrice(solBenchmark.currentPrice) : '—'}
            </div>
            <div
              className={`font-mono text-[11px] ${
                (solBenchmark?.priceChange24h ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {solBenchmark ? `${formatPct(solBenchmark.priceChange24h)} (24h)` : 'Syncing...'}
            </div>
          </div>

          <div className="terminal-panel rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Pools Audited</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
              {sweep ? sweep.pools.length : '—'}
            </div>
            <div className="font-mono text-[11px] text-slate-400">
              {sweep ? `${sweep.newPools.length} new • ${sweep.trendingPools.length} trending` : 'Live Solana DEX'}
            </div>
          </div>

          <div className="terminal-panel rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Alpha Signals</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-300">
              {sweep ? sweep.pools.filter((p) => p.verdict === 'ALPHA_BREAKOUT').length : '—'}
            </div>
            <div className="font-mono text-[11px] text-slate-400">Risk-adjusted breakouts</div>
          </div>

          <div className="terminal-panel rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Rug / Wash Alerts</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-rose-400">
              {sweep ? sweep.pools.filter((p) => p.verdict === 'WASH_OR_RUG_ALERT').length : '—'}
            </div>
            <div className="font-mono text-[11px] text-slate-400">Risk score ≥ 68/100</div>
          </div>

          <div className="terminal-panel rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Crypto ↔ Stocks r</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-sky-300">
              {sweep ? sweep.crossAsset.avgCryptoStockCorr.toFixed(2) : '—'}
            </div>
            <div className="font-mono text-[11px] text-slate-400">168h hourly log-returns</div>
          </div>

          <div className="terminal-panel rounded-xl p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Macro Regime</div>
            <div className="mt-1 truncate font-mono text-xs font-bold text-amber-300">
              {sweep ? sweep.crossAsset.regimeLabel.replace(/_/g, ' ') : 'CALIBRATING'}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
              {telemetry.tier.toUpperCase()} API • {telemetry.totalRequests} req
            </div>
          </div>
        </div>

        {/* TAB 1: MISSION CONTROL */}
        {activeTab === 'mission' ? (
          <div className="space-y-6">
            {/* Autonomous 5-Stage Pipeline Trace + Top Lists */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              {/* Left: Live Agent Trace */}
              <div className="terminal-panel rounded-2xl p-5 xl:col-span-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-mono text-sm font-semibold text-white">
                    <Activity className="h-4 w-4 text-emerald-400" />
                    Autonomous 5-Stage Research Pipeline
                  </h2>
                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                    {sweep ? sweep.sweepId : 'INITIALIZING'}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {trace.map((step) => (
                    <div
                      key={step.id}
                      className={`rounded-xl border p-3 transition ${
                        step.status === 'running'
                          ? 'border-emerald-500/45 bg-emerald-500/10'
                          : step.status === 'completed'
                            ? 'border-slate-800 bg-slate-950/70'
                            : 'border-slate-800/60 bg-slate-950/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {step.status === 'running' ? (
                            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                          ) : step.status === 'completed' ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          ) : (
                            <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
                          )}
                          <span className="font-mono text-xs font-semibold text-slate-100">
                            {step.stage}. {step.title}
                          </span>
                        </div>
                        {step.durationMs !== undefined ? (
                          <span className="font-mono text-[10px] text-slate-500">{step.durationMs}ms</span>
                        ) : null}
                      </div>
                      <p className="mt-1 pl-6 text-[11px] leading-relaxed text-slate-400">{step.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right: Top Opportunities + Top Rug/Wash Risk Alerts */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:col-span-7">
                <div className="terminal-panel rounded-2xl p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 font-mono text-sm font-semibold text-emerald-300">
                      <Zap className="h-4 w-4" />
                      Top Risk-Adjusted Candidates
                    </h2>
                    <button
                      onClick={() => setActiveTab('radar')}
                      className="font-mono text-[10px] text-slate-400 hover:text-emerald-300"
                    >
                      View all →
                    </button>
                  </div>
                  <div className="space-y-2">
                    {alphaPools.map((p) => (
                      <button
                        key={p.address}
                        onClick={() => void handleInspectPool(p)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-left transition hover:border-emerald-500/40"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono text-xs font-semibold text-white">{p.name}</div>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                            {p.dexName} • Liq {formatUsd(p.reserveUsd)} • Vol {formatUsd(p.volumeUsd.h24)}
                          </div>
                        </div>
                        <div className="shrink-0 text-right font-mono">
                          <div className="text-xs font-bold text-emerald-300">Opp {p.opportunityScore}</div>
                          <div className="text-[10px] text-slate-400">Risk {p.riskScore}/100</div>
                        </div>
                      </button>
                    ))}
                    {alphaPools.length === 0 && !isSweeping ? (
                      <p className="text-xs text-slate-500">No alpha breakout pools qualified in this cycle.</p>
                    ) : null}
                  </div>
                </div>

                <div className="terminal-panel rounded-2xl p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 font-mono text-sm font-semibold text-rose-300">
                      <ShieldAlert className="h-4 w-4" />
                      Wash-Trading &amp; Rug Hazard Alerts
                    </h2>
                    <button
                      onClick={() => {
                        setVerdictFilter('WASH_OR_RUG_ALERT');
                        setActiveTab('radar');
                      }}
                      className="font-mono text-[10px] text-slate-400 hover:text-rose-300"
                    >
                      Inspect all →
                    </button>
                  </div>
                  <div className="space-y-2">
                    {alertPools.map((p) => (
                      <button
                        key={p.address}
                        onClick={() => void handleInspectPool(p)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-rose-500/20 bg-rose-950/15 p-3 text-left transition hover:border-rose-500/45"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono text-xs font-semibold text-white">{p.name}</div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-rose-300/80">
                            {p.riskFactors[0]?.label ?? 'Elevated composite risk'} ({p.riskFactors[0]?.metricValue ?? ''})
                          </div>
                        </div>
                        <div className="shrink-0 text-right font-mono">
                          <div className="text-xs font-bold text-rose-400">Risk {p.riskScore}</div>
                          <div className="text-[10px] text-slate-400">Liq {formatUsd(p.reserveUsd)}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Embedded Live Deep Pool Audit Spotlight */}
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-mono text-sm font-semibold text-white">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  Live Autonomous Deep Pool Microstructure Audit
                </h2>
                <span className="font-mono text-[11px] text-slate-500">
                  Click any candidate or alert above to re-run live OHLCV audit
                </span>
              </div>
              <PoolAuditPanel audit={selectedAudit} loading={loadingAudit || (isSweeping && !selectedAudit)} />
            </div>
          </div>
        ) : null}

        {/* TAB 2: LONG-TAIL RADAR */}
        {activeTab === 'radar' ? (
          <div className="space-y-5">
            {/* Search & Filter Toolbar */}
            <div className="terminal-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'All Feeds'],
                    ['trending', 'Trending Solana'],
                    ['new', 'New Launches'],
                    ['top', 'Top Liquidity'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => {
                      setSearchResults(null);
                      setFeedFilter(id);
                    }}
                    className={`rounded-lg border px-3 py-1.5 font-mono text-xs transition ${
                      feedFilter === id && searchResults === null
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Live Solana Search Bar */}
              <form onSubmit={(e) => void handleLiveSearch(e)} className="flex flex-1 items-center gap-2 sm:max-w-md">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search live Solana pools (e.g. NVDA, JUP, BONK, mint)..."
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pl-8 pr-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/50 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching}
                  className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 font-mono text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                >
                  {isSearching ? '...' : 'Search'}
                </button>
                {searchResults !== null ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setSearchResults(null);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-300"
                  >
                    Clear
                  </button>
                ) : null}
              </form>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={verdictFilter}
                  onChange={(e) => setVerdictFilter(e.target.value as AgentVerdict | 'ALL')}
                  className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-200"
                >
                  <option value="ALL">All Verdicts</option>
                  <option value="ALPHA_BREAKOUT">ALPHA BREAKOUT</option>
                  <option value="HIGH_VELOCITY_WATCH">VELOCITY WATCH</option>
                  <option value="ESTABLISHED_CORE">ESTABLISHED CORE</option>
                  <option value="ELEVATED_RISK">ELEVATED RISK</option>
                  <option value="WASH_OR_RUG_ALERT">WASH / RUG ALERT</option>
                </select>

                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-300">
                  <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortField)}
                    className="bg-transparent text-xs focus:outline-none"
                  >
                    <option value="opportunity">Sort: Opportunity</option>
                    <option value="risk">Sort: Risk Score</option>
                    <option value="volume">Sort: 24h Volume</option>
                    <option value="liquidity">Sort: Liquidity</option>
                    <option value="vl">Sort: V/L Churn</option>
                    <option value="change1h">Sort: 1h Change</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Scanner Table */}
            <div className="terminal-panel overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5 font-mono text-[11px] text-slate-400">
                <span>
                  Showing <strong className="text-white">{displayedPools.length}</strong> live Solana pools
                  {searchResults !== null ? ` matching "${searchInput}"` : ''} — click any row to run 48h OHLCV deep audit
                </span>
                <span className="text-emerald-400">Data by CoinGecko API</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/70 text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Pool / DEX</th>
                      <th className="px-3 py-3 text-right">Price</th>
                      <th className="px-3 py-3 text-right">1h / 24h</th>
                      <th className="px-3 py-3 text-right">Liquidity</th>
                      <th className="px-3 py-3 text-right">24h Vol</th>
                      <th className="px-3 py-3 text-right">V/L</th>
                      <th className="px-3 py-3 text-right">Tx/Trader</th>
                      <th className="px-3 py-3 text-right">Age</th>
                      <th className="px-3 py-3 text-center">Risk / Opp</th>
                      <th className="px-4 py-3 text-right">Agent Verdict</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 tabular-nums">
                    {displayedPools.map((p) => {
                      const v = verdictStyles(p.verdict);
                      const isSelected = selectedAudit?.pool.address === p.address;
                      return (
                        <tr
                          key={`${p.sourceFeed}-${p.address}`}
                          onClick={() => void handleInspectPool(p)}
                          className={`cursor-pointer transition hover:bg-emerald-500/8 ${
                            isSelected ? 'bg-emerald-500/12' : ''
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              {p.baseToken.imageUrl ? (
                                <img
                                  src={p.baseToken.imageUrl}
                                  alt={p.baseToken.symbol}
                                  className="h-6 w-6 rounded-full border border-slate-700 bg-slate-900 object-cover"
                                />
                              ) : (
                                <div className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-[9px] font-bold text-slate-300">
                                  {p.baseToken.symbol.slice(0, 2)}
                                </div>
                              )}
                              <div>
                                <div className="font-semibold text-white">{p.name}</div>
                                <div className="text-[10px] text-slate-500">{p.dexName}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right text-slate-100">{formatPrice(p.priceUsd)}</td>
                          <td className="px-3 py-3 text-right">
                            <div className={p.priceChangePct.h1 >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                              {formatPct(p.priceChangePct.h1, 1)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              24h {formatPct(p.priceChangePct.h24, 1)}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right text-slate-200">{formatUsd(p.reserveUsd)}</td>
                          <td className="px-3 py-3 text-right text-slate-200">{formatUsd(p.volumeUsd.h24)}</td>
                          <td className="px-3 py-3 text-right text-sky-300">
                            {p.metrics.volumeToLiquidity.toFixed(1)}x
                          </td>
                          <td
                            className={`px-3 py-3 text-right ${
                              p.metrics.txPerUniqueTrader24h > 10 ? 'font-bold text-rose-400' : 'text-slate-300'
                            }`}
                          >
                            {p.metrics.txPerUniqueTrader24h.toFixed(1)}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-400">{formatAge(p.ageHours)}</td>
                          <td className="px-3 py-3 text-center">
                            <span
                              className={`font-bold ${
                                p.riskScore >= 68
                                  ? 'text-rose-400'
                                  : p.riskScore >= 45
                                    ? 'text-amber-300'
                                    : 'text-emerald-400'
                              }`}
                            >
                              {p.riskScore}
                            </span>
                            <span className="mx-1 text-slate-600">/</span>
                            <span className="text-sky-300">{p.opportunityScore}</span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${v.badge}`}>
                              {v.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Selected Pool Deep Audit Panel directly below Radar */}
            <PoolAuditPanel audit={selectedAudit} loading={loadingAudit} />
          </div>
        ) : null}

        {/* TAB 3: CROSS-ASSET & RWAS */}
        {activeTab === 'cross-asset' && sweep ? (
          <CrossAssetView regime={sweep.crossAsset} />
        ) : activeTab === 'cross-asset' ? (
          <div className="terminal-panel flex h-64 items-center justify-center rounded-2xl font-mono text-xs text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
            Computing 168h cross-asset correlation matrix via CoinGecko API...
          </div>
        ) : null}

        {/* TAB 4: RESEARCH BRIEFS */}
        {activeTab === 'briefs' && sweep ? (
          <BriefStudioView sweep={sweep} selectedAudit={selectedAudit} />
        ) : activeTab === 'briefs' ? (
          <div className="terminal-panel flex h-64 items-center justify-center rounded-2xl font-mono text-xs text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
            Synthesizing autonomous research brief...
          </div>
        ) : null}

        {/* TAB 5: MCP & AGENT OPS */}
        {activeTab === 'mcp' ? (
          <McpPlaygroundView
            agent={agentRef.current}
            telemetry={telemetry}
            onConfigureApi={handleConfigureApi}
          />
        ) : null}
      </main>

      {/* Persistent Footer with Mandatory CoinGecko Attribution on Every Screen */}
      <footer className="mt-10 border-t border-slate-800/80 bg-[#05080c] py-4">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 font-mono text-[11px] text-slate-400 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-emerald-300">Data by CoinGecko API</span>
            <span className="text-slate-600">|</span>
            <span>TAILHAWK — Superteam × CoinGecko &quot;Long Tail&quot; Hackathon on Solana (AI Agents Track)</span>
          </div>
          <div className="flex items-center gap-3 text-slate-500">
            <span>Zero hardcoded keys • MIT License</span>
            <span>•</span>
            <span>Research analytics only; not financial advice</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
