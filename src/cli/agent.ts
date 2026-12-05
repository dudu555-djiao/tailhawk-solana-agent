#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { TailhawkAgent } from '../core/agentEngine';
import { CoinGeckoLongTailClient } from '../core/coingeckoClient';
import { formatAge, formatPct, formatPrice, formatUsd, scoreSolanaPool } from '../core/quantEngine';

function parseArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  return undefined;
}

function hasFlag(args: string[], flag: string): boolean {
  return args.includes(flag);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const command = args[0] || 'scan';
  const asJson = hasFlag(args, '--json');
  const outPath = parseArg(args, '--out');
  const limit = Number(parseArg(args, '--limit') ?? '12');

  const client = new CoinGeckoLongTailClient();
  const agent = new TailhawkAgent(client);

  if (command === 'help' || command === '--help' || command === '-h') {
    console.log(`
TAILHAWK — Autonomous Solana Long-Tail Intelligence Agent (Data by CoinGecko API)

Usage:
  npm run agent -- scan [--limit 12] [--out reports/brief.md] [--json]
  npm run agent -- audit <query-or-pool-address> [--out reports/audit.md] [--json]
  npm run agent -- regime [--json]
  npm run agent -- search <query> [--json]

Environment variables (all optional; zero-key public mode works out of the box):
  COINGECKO_API_KEY   Optional CoinGecko Demo or Pro API key
  COINGECKO_API_TIER  "public" (default) | "demo" | "pro"
  LLM_API_KEY         Optional OpenAI-compatible key for executive narrative enrichment
`);
    return;
  }

  if (command === 'scan') {
    if (!asJson) {
      console.error('[TAILHAWK] Running autonomous 5-stage Solana long-tail sweep (Data by CoinGecko API)...');
    }
    const result = await agent.runAutonomousSweep((steps) => {
      if (asJson) return;
      const active = [...steps].reverse().find((s) => s.status === 'completed' || s.status === 'warning');
      if (active) {
        console.error(`  [Stage ${active.stage}/5] ${active.title}: ${active.detail}`);
      }
    });

    if (outPath) {
      const absOut = resolve(process.cwd(), outPath);
      await mkdir(dirname(absOut), { recursive: true });
      const content = asJson ? JSON.stringify(result, null, 2) : result.markdownBrief;
      await writeFile(absOut, content, 'utf8');
      console.error(`[TAILHAWK] Saved report -> ${absOut}`);
    }

    if (asJson) {
      console.log(
        JSON.stringify(
          {
            attribution: 'Data by CoinGecko API',
            sweepId: result.sweepId,
            generatedAt: result.generatedAt,
            regime: result.crossAsset.regimeLabel,
            totalPoolsAudited: result.pools.length,
            topPools: result.pools.slice(0, limit),
            focusAudit: result.focusAudit
              ? {
                  pool: result.focusAudit.pool.name,
                  verdict: result.focusAudit.pool.verdict,
                  riskScore: result.focusAudit.pool.riskScore,
                  ohlcvDiagnostics: result.focusAudit.ohlcvDiagnostics,
                }
              : null,
            telemetry: result.telemetry,
          },
          null,
          2,
        ),
      );
      return;
    }

    console.log(result.markdownBrief);
    return;
  }

  if (command === 'audit') {
    const query = args[1];
    if (!query) {
      console.error('Error: Please provide a Solana token symbol, mint address, or pool address.');
      process.exit(1);
    }
    const audit = await agent.auditByQuery(query);
    if (!audit) {
      console.error(`No Solana pool found on CoinGecko/GeckoTerminal for query: "${query}"`);
      process.exit(1);
    }

    if (outPath) {
      const absOut = resolve(process.cwd(), outPath);
      await mkdir(dirname(absOut), { recursive: true });
      await writeFile(absOut, asJson ? JSON.stringify(audit, null, 2) : audit.markdownReport, 'utf8');
      console.error(`[TAILHAWK] Saved pool audit -> ${absOut}`);
    }

    if (asJson) {
      console.log(JSON.stringify({ attribution: 'Data by CoinGecko API', ...audit }, null, 2));
    } else {
      console.log(audit.markdownReport);
    }
    return;
  }

  if (command === 'regime') {
    const regime = await agent.analyzeCrossAssetRegime();
    if (asJson) {
      console.log(JSON.stringify({ attribution: 'Data by CoinGecko API', ...regime }, null, 2));
      return;
    }

    console.log('# TAILHAWK Cross-Asset Regime & Correlation Matrix');
    console.log('> Data by CoinGecko API\n');
    console.log(`Regime: ${regime.regimeLabel}`);
    console.log(`${regime.regimeSummary}\n`);
    console.log(
      `Avg Corr (Crypto <-> Tokenized Stocks): ${regime.avgCryptoStockCorr.toFixed(2)} | Avg Corr (Crypto <-> Tokenized Gold): ${regime.avgCryptoGoldCorr.toFixed(2)}\n`,
    );
    const header = ['Asset'.padEnd(8), ...regime.matrixLabels.map((l) => l.padStart(7))].join(' ');
    console.log(header);
    regime.correlationMatrix.forEach((row, idx) => {
      const label = regime.matrixLabels[idx].padEnd(8);
      console.log([label, ...row.map((v) => v.toFixed(2).padStart(7))].join(' '));
    });
    return;
  }

  if (command === 'search') {
    const query = args[1];
    if (!query) {
      console.error('Error: Provide a search query (e.g., NVDA, SOL, JUP, mint address).');
      process.exit(1);
    }
    const pools = (await client.searchSolanaPools(query)).slice(0, limit).map(scoreSolanaPool);
    if (asJson) {
      console.log(JSON.stringify({ attribution: 'Data by CoinGecko API', query, pools }, null, 2));
      return;
    }
    console.log(`TAILHAWK Solana Search: "${query}" (Data by CoinGecko API)\n`);
    for (const p of pools) {
      console.log(
        `- ${p.name.padEnd(22)} | ${p.dexName.padEnd(14)} | Price ${formatPrice(p.priceUsd).padEnd(11)} | Liq ${formatUsd(p.reserveUsd).padEnd(8)} | 24h Vol ${formatUsd(p.volumeUsd.h24).padEnd(8)} | Age ${formatAge(p.ageHours).padEnd(5)} | 1h ${formatPct(p.priceChangePct.h1, 1).padEnd(7)} | Risk ${p.riskScore}/100 [${p.verdict}]`,
      );
    }
    return;
  }

  console.error(`Unknown command: "${command}". Run with --help for usage.`);
  process.exit(1);
}

main().catch((err) => {
  console.error('[TAILHAWK ERROR]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
