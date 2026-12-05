#!/usr/bin/env node
/**
 * TAILHAWK Model Context Protocol (MCP) Stdio Server
 * Implements JSON-RPC 2.0 MCP tool discovery and execution over stdin/stdout.
 * Data by CoinGecko API (zero hardcoded keys; supports public keyless + optional COINGECKO_API_KEY).
 */
import * as readline from 'node:readline';
import { TailhawkAgent } from '../core/agentEngine';
import { CoinGeckoLongTailClient } from '../core/coingeckoClient';
import { scoreSolanaPool } from '../core/quantEngine';

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const client = new CoinGeckoLongTailClient();
const agent = new TailhawkAgent(client);

const TOOLS = [
  {
    name: 'scan_solana_long_tail',
    description:
      'Autonomously scans trending, newly launched, and top Solana DEX pools via CoinGecko/GeckoTerminal API and scores every pool for liquidity traps, FDV distortion, wash-trading churn, and breakout velocity. Data by CoinGecko API.',
    inputSchema: {
      type: 'object',
      properties: {
        feed: {
          type: 'string',
          enum: ['all', 'trending', 'new', 'top'],
          description: 'Which Solana on-chain pool feed to inspect (default: all).',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of scored pools to return (default: 10).',
        },
      },
    },
  },
  {
    name: 'audit_solana_pool',
    description:
      'Runs a deep microstructure and rug-risk due-diligence audit on any Solana pool address, token mint, or ticker (including tokenized equities like NVDAx) with live 48h hourly OHLCV diagnostics. Data by CoinGecko API.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Solana pool address, token mint address, or token symbol (e.g. "NVDA", "SOL", or pool address).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'analyze_cross_asset_regime',
    description:
      'Computes a live 168-hour log-return Pearson correlation matrix across Solana crypto, tokenized stocks (xStocks/bStocks), and tokenized gold, plus live CoinGecko Trending RWA benchmark vs on-chain spot spreads. Data by CoinGecko API.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'generate_research_brief',
    description:
      'Executes the full 5-stage TAILHAWK autonomous research pipeline and returns a publication-ready Markdown due-diligence memo with CoinGecko API attribution.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'search_solana_pools',
    description:
      'Searches live Solana pools on CoinGecko/GeckoTerminal by symbol, name, or mint address and returns scored risk/opportunity metrics. Data by CoinGecko API.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query (symbol, token name, or Solana address).',
        },
        limit: {
          type: 'number',
          description: 'Max pools to return (default: 8).',
        },
      },
      required: ['query'],
    },
  },
];

function sendResponse(payload: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`);
}

async function handleToolCall(name: string, args: Record<string, unknown>) {
  if (name === 'scan_solana_long_tail') {
    const feed = String(args.feed ?? 'all');
    const limit = Math.min(30, Math.max(1, Number(args.limit ?? 10)));
    const lists = [];
    if (feed === 'all' || feed === 'trending') lists.push(...(await client.getSolanaTrendingPools(1)));
    if (feed === 'all' || feed === 'new') lists.push(...(await client.getSolanaNewPools(1)));
    if (feed === 'all' || feed === 'top') lists.push(...(await client.getSolanaTopPools(1)));

    const dedup = new Map<string, ReturnType<typeof scoreSolanaPool>>();
    for (const p of lists) {
      if (!dedup.has(p.address)) dedup.set(p.address, scoreSolanaPool(p));
    }
    const scored = Array.from(dedup.values()).slice(0, limit);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              attribution: 'Data by CoinGecko API',
              feed,
              count: scored.length,
              pools: scored.map((p) => ({
                name: p.name,
                address: p.address,
                dex: p.dexName,
                priceUsd: p.priceUsd,
                reserveUsd: p.reserveUsd,
                volume24hUsd: p.volumeUsd.h24,
                ageHours: p.ageHours,
                riskScore: p.riskScore,
                opportunityScore: p.opportunityScore,
                verdict: p.verdict,
                metrics: p.metrics,
                topRiskFactor: p.riskFactors[0] ?? null,
              })),
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'audit_solana_pool') {
    const query = String(args.query ?? '').trim();
    if (!query) throw new Error('Missing required argument: query');
    const audit = await agent.auditByQuery(query);
    if (!audit) {
      return {
        content: [{ type: 'text', text: `No Solana pool found for "${query}". (Data by CoinGecko API)` }],
      };
    }
    return {
      content: [{ type: 'text', text: audit.markdownReport }],
    };
  }

  if (name === 'analyze_cross_asset_regime') {
    const regime = await agent.analyzeCrossAssetRegime();
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              attribution: 'Data by CoinGecko API',
              regimeLabel: regime.regimeLabel,
              regimeSummary: regime.regimeSummary,
              avgCryptoStockCorr: regime.avgCryptoStockCorr,
              avgCryptoGoldCorr: regime.avgCryptoGoldCorr,
              matrixLabels: regime.matrixLabels,
              correlationMatrix: regime.correlationMatrix,
              trendingRwas: regime.trendingRwas,
              global: regime.global,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (name === 'generate_research_brief') {
    const sweep = await agent.runAutonomousSweep();
    return {
      content: [{ type: 'text', text: sweep.markdownBrief }],
    };
  }

  if (name === 'search_solana_pools') {
    const query = String(args.query ?? '').trim();
    const limit = Math.min(20, Math.max(1, Number(args.limit ?? 8)));
    if (!query) throw new Error('Missing required argument: query');
    const pools = (await client.searchSolanaPools(query)).slice(0, limit).map(scoreSolanaPool);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              attribution: 'Data by CoinGecko API',
              query,
              count: pools.length,
              pools: pools.map((p) => ({
                name: p.name,
                address: p.address,
                dex: p.dexName,
                priceUsd: p.priceUsd,
                reserveUsd: p.reserveUsd,
                volume24hUsd: p.volumeUsd.h24,
                riskScore: p.riskScore,
                opportunityScore: p.opportunityScore,
                verdict: p.verdict,
              })),
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  throw new Error(`Unknown tool: ${name}`);
}

async function handleRequest(req: JsonRpcRequest): Promise<void> {
  const { id, method, params = {} } = req;

  if (method === 'notifications/initialized') {
    return;
  }

  try {
    if (method === 'initialize') {
      sendResponse({
        id: id ?? null,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: 'tailhawk-solana-agent',
            version: '1.0.0',
          },
        },
      });
      return;
    }

    if (method === 'ping') {
      sendResponse({ id: id ?? null, result: {} });
      return;
    }

    if (method === 'tools/list') {
      sendResponse({
        id: id ?? null,
        result: { tools: TOOLS },
      });
      return;
    }

    if (method === 'tools/call') {
      const toolName = String(params.name ?? '');
      const toolArgs = (params.arguments ?? {}) as Record<string, unknown>;
      const result = await handleToolCall(toolName, toolArgs);
      sendResponse({ id: id ?? null, result });
      return;
    }

    sendResponse({
      id: id ?? null,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    sendResponse({
      id: id ?? null,
      error: {
        code: -32000,
        message: err instanceof Error ? err.message : String(err),
      },
    });
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed) as JsonRpcRequest;
    void handleRequest(req);
  } catch {
    sendResponse({
      id: null,
      error: { code: -32700, message: 'Parse error: expected valid JSON-RPC 2.0 line' },
    });
  }
});
