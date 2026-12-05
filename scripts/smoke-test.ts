import { spawn } from 'node:child_process';
import { TailhawkAgent } from '../src/core/agentEngine';
import { CoinGeckoLongTailClient } from '../src/core/coingeckoClient';

async function testMcpStdio(): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('npx', ['tsx', 'src/mcp/server.ts'], {
      cwd: process.cwd(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses: Array<Record<string, unknown>> = [];
    let buffer = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error('MCP stdio test timed out'));
    }, 25_000);

    child.stdout.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line) as Record<string, unknown>;
        responses.push(msg);

        if (msg.id === 1) {
          child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`);
        } else if (msg.id === 2) {
          const tools = ((msg.result as { tools?: unknown[] })?.tools ?? []).length;
          console.log(`  [MCP] tools/list OK -> ${tools} tools registered`);
          child.stdin.write(
            `${JSON.stringify({
              jsonrpc: '2.0',
              id: 3,
              method: 'tools/call',
              params: { name: 'search_solana_pools', arguments: { query: 'NVDA', limit: 3 } },
            })}\n`,
          );
        } else if (msg.id === 3) {
          const text = ((msg.result as { content?: Array<{ text?: string }> })?.content?.[0]?.text ?? '');
          if (!text.includes('Data by CoinGecko API')) {
            clearTimeout(timer);
            child.kill('SIGTERM');
            reject(new Error('MCP response missing mandatory "Data by CoinGecko API" attribution'));
            return;
          }
          console.log(`  [MCP] tools/call(search_solana_pools: NVDA) OK -> ${text.length} bytes with attribution`);
          clearTimeout(timer);
          child.kill('SIGTERM');
          resolve();
        }
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'smoke-test', version: '1.0' } },
      })}\n`,
    );
  });
}

async function main(): Promise<void> {
  console.log('=== TAILHAWK End-to-End Live Smoke Test (Data by CoinGecko API) ===');

  const client = new CoinGeckoLongTailClient();
  const agent = new TailhawkAgent(client);

  console.log('1) Running full 5-stage autonomous Solana sweep...');
  const sweep = await agent.runAutonomousSweep();
  console.log(`   - Sweep ID: ${sweep.sweepId}`);
  console.log(`   - Total unique Solana pools audited: ${sweep.pools.length}`);
  console.log(`   - Cross-asset matrix size: ${sweep.crossAsset.assets.length}x${sweep.crossAsset.assets.length} (${sweep.crossAsset.regimeLabel})`);
  console.log(`   - Trending RWAs fetched: ${sweep.crossAsset.trendingRwas.length}`);
  console.log(`   - Focus OHLCV candles: ${sweep.focusAudit?.candles.length ?? 0}`);
  console.log(`   - API Telemetry: ${JSON.stringify(sweep.telemetry)}`);

  if (sweep.pools.length < 10) {
    throw new Error(`Expected >=10 live Solana pools, got ${sweep.pools.length}`);
  }
  if (!sweep.markdownBrief.includes('Data by CoinGecko API')) {
    throw new Error('Sweep brief missing mandatory CoinGecko attribution');
  }

  console.log('2) Testing live Solana tokenized-stock pool audit ("NVDA")...');
  const nvdaAudit = await agent.auditByQuery('NVDA');
  if (!nvdaAudit) {
    throw new Error('Failed to find live NVDA Solana pool');
  }
  console.log(`   - Audited: ${nvdaAudit.pool.name} on ${nvdaAudit.pool.dexName} | Risk ${nvdaAudit.pool.riskScore}/100 | Candles: ${nvdaAudit.candles.length}`);

  console.log('3) Testing live stdio MCP JSON-RPC 2.0 server...');
  await testMcpStdio();

  console.log('=== ALL SMOKE TESTS PASSED ===');
}

main().catch((err) => {
  console.error('SMOKE TEST FAILED:', err);
  process.exit(1);
});
