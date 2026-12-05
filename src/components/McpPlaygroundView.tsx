import React, { useState } from 'react';
import { Check, Copy, KeyRound, Loader2, Play, Server, Terminal } from 'lucide-react';
import { TailhawkAgent } from '../core/agentEngine';
import { scoreSolanaPool } from '../core/quantEngine';
import type { ApiTelemetry, ApiTier } from '../core/types';

type McpToolName =
  | 'scan_solana_long_tail'
  | 'audit_solana_pool'
  | 'analyze_cross_asset_regime'
  | 'search_solana_pools'
  | 'generate_research_brief';

const MCP_TOOL_SPECS: Array<{
  name: McpToolName;
  description: string;
  defaultParams: Record<string, unknown>;
}> = [
  {
    name: 'scan_solana_long_tail',
    description: 'Scans live Solana trending/new/top DEX pools with 6-factor rug & wash-trading scores.',
    defaultParams: { feed: 'trending', limit: 6 },
  },
  {
    name: 'audit_solana_pool',
    description: 'Deep microstructure + 48h OHLCV audit on any Solana ticker, mint, or pool (e.g. NVDA, SOL).',
    defaultParams: { query: 'NVDA' },
  },
  {
    name: 'analyze_cross_asset_regime',
    description: 'Computes 168h hourly Pearson correlations across Crypto × Tokenized Stocks × Gold & RWAs.',
    defaultParams: {},
  },
  {
    name: 'search_solana_pools',
    description: 'Searches Solana pools via CoinGecko/GeckoTerminal and returns risk/opportunity telemetry.',
    defaultParams: { query: 'SOL', limit: 5 },
  },
  {
    name: 'generate_research_brief',
    description: 'Executes the full 5-stage autonomous sweep and returns the Markdown investment brief.',
    defaultParams: {},
  },
];

const MCP_CONFIG_SNIPPET = `{
  "mcpServers": {
    "tailhawk-solana": {
      "command": "npm",
      "args": ["run", "--silent", "mcp"],
      "cwd": "/path/to/coingecko-solana-hackathon-2026",
      "env": {
        "COINGECKO_API_TIER": "public"
      }
    }
  }
}`;

export const McpPlaygroundView: React.FC<{
  agent: TailhawkAgent;
  telemetry: ApiTelemetry;
  onConfigureApi: (apiKey: string, tier: ApiTier) => void;
}> = ({ agent, telemetry, onConfigureApi }) => {
  const [selectedTool, setSelectedTool] = useState<McpToolName>('audit_solana_pool');
  const [paramsText, setParamsText] = useState(
    JSON.stringify(MCP_TOOL_SPECS[1].defaultParams, null, 2),
  );
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<string>('');
  const [copiedCfg, setCopiedCfg] = useState(false);

  const [sessionKey, setSessionKey] = useState('');
  const [sessionTier, setSessionTier] = useState<ApiTier>(telemetry.tier);
  const [keyApplied, setKeyApplied] = useState(false);

  const handleSelectTool = (name: McpToolName) => {
    setSelectedTool(name);
    const spec = MCP_TOOL_SPECS.find((t) => t.name === name);
    setParamsText(JSON.stringify(spec?.defaultParams ?? {}, null, 2));
    setOutput('');
  };

  const handleRunTool = async () => {
    setRunning(true);
    setOutput('');
    try {
      const args = (paramsText.trim() ? JSON.parse(paramsText) : {}) as Record<string, unknown>;
      const client = agent.getClient();

      if (selectedTool === 'scan_solana_long_tail') {
        const feed = String(args.feed ?? 'trending');
        const limit = Number(args.limit ?? 6);
        const raw =
          feed === 'new'
            ? await client.getSolanaNewPools(1)
            : feed === 'top'
              ? await client.getSolanaTopPools(1)
              : await client.getSolanaTrendingPools(1);
        const scored = raw.slice(0, limit).map(scoreSolanaPool);
        setOutput(
          JSON.stringify(
            {
              jsonrpc: '2.0',
              result: {
                attribution: 'Data by CoinGecko API',
                tool: selectedTool,
                count: scored.length,
                pools: scored.map((p) => ({
                  name: p.name,
                  dex: p.dexName,
                  address: p.address,
                  priceUsd: p.priceUsd,
                  reserveUsd: p.reserveUsd,
                  volume24hUsd: p.volumeUsd.h24,
                  riskScore: p.riskScore,
                  opportunityScore: p.opportunityScore,
                  verdict: p.verdict,
                })),
              },
            },
            null,
            2,
          ),
        );
      } else if (selectedTool === 'audit_solana_pool') {
        const query = String(args.query ?? 'NVDA');
        const audit = await agent.auditByQuery(query);
        setOutput(
          audit
            ? audit.markdownReport
            : JSON.stringify({ error: `No Solana pool matched "${query}"` }, null, 2),
        );
      } else if (selectedTool === 'analyze_cross_asset_regime') {
        const regime = await agent.analyzeCrossAssetRegime();
        setOutput(
          JSON.stringify(
            {
              jsonrpc: '2.0',
              result: {
                attribution: 'Data by CoinGecko API',
                regimeLabel: regime.regimeLabel,
                regimeSummary: regime.regimeSummary,
                avgCryptoStockCorr: regime.avgCryptoStockCorr,
                avgCryptoGoldCorr: regime.avgCryptoGoldCorr,
                matrixLabels: regime.matrixLabels,
                correlationMatrix: regime.correlationMatrix,
                trendingRwasCount: regime.trendingRwas.length,
              },
            },
            null,
            2,
          ),
        );
      } else if (selectedTool === 'search_solana_pools') {
        const query = String(args.query ?? 'SOL');
        const limit = Number(args.limit ?? 5);
        const pools = (await client.searchSolanaPools(query)).slice(0, limit).map(scoreSolanaPool);
        setOutput(
          JSON.stringify(
            {
              jsonrpc: '2.0',
              result: {
                attribution: 'Data by CoinGecko API',
                query,
                pools: pools.map((p) => ({
                  name: p.name,
                  dex: p.dexName,
                  reserveUsd: p.reserveUsd,
                  volume24hUsd: p.volumeUsd.h24,
                  riskScore: p.riskScore,
                  verdict: p.verdict,
                })),
              },
            },
            null,
            2,
          ),
        );
      } else if (selectedTool === 'generate_research_brief') {
        const sweep = await agent.runAutonomousSweep();
        setOutput(sweep.markdownBrief);
      }
    } catch (err) {
      setOutput(`Error executing MCP tool: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRunning(false);
    }
  };

  const handleApplyKey = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedTier: ApiTier = sessionKey.trim()
      ? sessionTier === 'public'
        ? 'demo'
        : sessionTier
      : 'public';
    onConfigureApi(sessionKey.trim(), resolvedTier);
    setKeyApplied(true);
    setTimeout(() => setKeyApplied(false), 2200);
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Live Browser MCP Tool Tester */}
      <div className="terminal-panel rounded-2xl p-5 xl:col-span-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 font-mono text-sm font-semibold text-white">
              <Server className="h-4 w-4 text-emerald-400" />
              Live MCP Tool Sandbox (Model Context Protocol)
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Test the exact 5 tools exposed by TAILHAWK&apos;s stdio MCP server (<code className="text-emerald-300">npm run mcp</code>) against live CoinGecko API data.
            </p>
          </div>
          <span className="font-mono text-[10px] text-slate-500">Data by CoinGecko API</span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {MCP_TOOL_SPECS.map((tool) => (
            <button
              key={tool.name}
              onClick={() => handleSelectTool(tool.name)}
              className={`rounded-xl border p-3 text-left transition ${
                selectedTool === tool.name
                  ? 'border-emerald-500/45 bg-emerald-500/10'
                  : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
              }`}
            >
              <div className="font-mono text-xs font-semibold text-emerald-300">{tool.name}</div>
              <div className="mt-1 text-[11px] leading-snug text-slate-400">{tool.description}</div>
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between">
            <label className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              JSON-RPC Tool Arguments
            </label>
            <button
              onClick={() => void handleRunTool()}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3.5 py-1.5 font-mono text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {running ? 'Executing Live...' : 'Execute Live Tool'}
            </button>
          </div>
          <textarea
            value={paramsText}
            onChange={(e) => setParamsText(e.target.value)}
            rows={3}
            className="w-full rounded-xl border border-slate-800 bg-[#070b11] p-3 font-mono text-xs text-slate-200 focus:border-emerald-500/50 focus:outline-none"
          />
        </div>

        <div className="mt-4">
          <div className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Live Tool Output
          </div>
          <pre className="h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-800 bg-[#070b11] p-3.5 font-mono text-[11px] leading-relaxed text-emerald-100/90">
            {output || '// Click "Execute Live Tool" to run an autonomous live CoinGecko API call.'}
          </pre>
        </div>
      </div>

      {/* Right Column: MCP Config, CLI Commands & API Telemetry / BYO Key */}
      <div className="space-y-6 xl:col-span-5">
        <div className="terminal-panel rounded-2xl p-5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-mono text-sm font-semibold text-white">
              <Terminal className="h-4 w-4 text-violet-400" />
              Plug Into Claude / Cursor / OpenClaw
            </h3>
            <button
              onClick={() => {
                void navigator.clipboard.writeText(MCP_CONFIG_SNIPPET);
                setCopiedCfg(true);
                setTimeout(() => setCopiedCfg(false), 1800);
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-300 hover:text-emerald-300"
            >
              {copiedCfg ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              {copiedCfg ? 'Copied' : 'Copy JSON'}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-[#070b11] p-3 font-mono text-[11px] text-slate-300">
            {MCP_CONFIG_SNIPPET}
          </pre>

          <div className="mt-4 space-y-1.5 border-t border-slate-800/80 pt-3 font-mono text-[11px]">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Autonomous CLI Commands</div>
            <div className="rounded-lg bg-slate-950/90 px-2.5 py-1.5 text-emerald-300">
              npm run agent -- scan --out reports/brief.md
            </div>
            <div className="rounded-lg bg-slate-950/90 px-2.5 py-1.5 text-sky-300">
              npm run agent -- audit NVDA
            </div>
            <div className="rounded-lg bg-slate-950/90 px-2.5 py-1.5 text-amber-300">
              npm run agent -- regime
            </div>
          </div>
        </div>

        {/* Live Rate-Paced API Telemetry + Optional Session-Only Key */}
        <div className="terminal-panel rounded-2xl p-5">
          <h3 className="flex items-center gap-2 font-mono text-sm font-semibold text-white">
            <KeyRound className="h-4 w-4 text-amber-400" />
            CoinGecko API Mode & Telemetry
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Works out-of-the-box in keyless public mode with rate-paced SWR caching. Optionally supply your own Demo/Pro key in-memory for this browser session (never persisted or bundled).
          </p>

          <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-xs">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] text-slate-400">API Tier</div>
              <div className="mt-0.5 font-semibold uppercase text-emerald-300">{telemetry.tier}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] text-slate-400">Live Calls</div>
              <div className="mt-0.5 font-semibold tabular-nums text-white">{telemetry.totalRequests}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] text-slate-400">Cache Hits</div>
              <div className="mt-0.5 font-semibold tabular-nums text-sky-300">{telemetry.cacheHits}</div>
            </div>
          </div>

          <form onSubmit={handleApplyKey} className="mt-3 space-y-2.5">
            <div className="flex gap-2">
              <select
                value={sessionTier}
                onChange={(e) => setSessionTier(e.target.value as ApiTier)}
                className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 font-mono text-xs text-slate-200 focus:border-emerald-500/40 focus:outline-none"
              >
                <option value="public">Public (No Key)</option>
                <option value="demo">Demo Key</option>
                <option value="pro">Pro / Analyst Key</option>
              </select>
              <input
                type="password"
                value={sessionKey}
                onChange={(e) => setSessionKey(e.target.value)}
                placeholder="Optional CG-xxxx key (memory only)"
                className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-emerald-500/40 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 font-mono text-xs font-medium text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300"
            >
              {keyApplied ? 'Session API Tier Updated ✓' : 'Apply Session API Tier (Memory Only)'}
            </button>
          </form>

          {telemetry.activeEndpoints.length > 0 ? (
            <div className="mt-3 border-t border-slate-800/80 pt-3">
              <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                Verified Live Endpoints ({telemetry.activeEndpoints.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {telemetry.activeEndpoints.map((ep) => (
                  <span
                    key={ep}
                    className="rounded border border-slate-800 bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                  >
                    {ep}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
