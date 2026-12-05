# TAILHAWK — Autonomous Solana Long-Tail Intelligence & Due-Diligence Agent

> **Data by CoinGecko API**  
> Built for the **Superteam × CoinGecko API "Long Tail" Hackathon on Solana** — **AI Agents Track**  
> **Live Demo:** https://dudu555-djiao.github.io/tailhawk-solana-agent/

**TAILHAWK** is an autonomous, quantitative Solana research and risk-auditing agent that monitors the Solana long tail in real time — combining **live GeckoTerminal Solana DEX microstructure feeds**, **CoinGecko cross-asset market data (Crypto × Tokenized Stocks × Tokenized Gold & Trending RWAs)**, a **6-factor rug & wash-trading scoring engine**, an interactive **Mission Control Web Dashboard**, a headless **Autonomous CLI**, and a **Model Context Protocol (MCP) stdio server** ready for Claude Desktop, Cursor, and OpenClaw.

Works **100% live out of the box with zero API keys** (public rate-paced SWR mode), and upgrades cleanly via environment variables (`COINGECKO_API_KEY`, `COINGECKO_API_TIER=demo|pro`) with **zero hardcoded secrets**.

---

## Why TAILHAWK?

Most Solana long-tail tokens, freshly launched pools, and on-chain tokenized stocks (`NVDAx`, `CRCLx`, `SPCXx`, etc.) trade in fragmented, noisy DEX pools where raw price charts hide structural hazards:
- **Micro-liquidity traps** and **50x+ FDV-to-liquidity overhang**
- **Automated wash-trading / MEV ping-pong loops** disguised as organic volume
- **Ultra-fresh launch windows (<6h)** and sudden 1h seller distribution
- **Macro regime shifts** where Solana beta couples tightly to tokenized equities or rotates defensively into tokenized gold (`PAXG` / `XAUT`)

TAILHAWK runs an observable **5-stage autonomous research pipeline**:
1. **Discovery Sweep** — Ingests live Solana trending, newly deployed, and top liquidity pools across Raydium, PumpSwap, Meteora, Orca, and more.
2. **6-Factor Quantitative Triage** — Scores every pool (`0–100` Risk Score + `0–100` Opportunity Score) across liquidity depth, FDV distortion, `tx / unique_trader` wash signatures, 24h `V/L` churn anomalies, pool age, and 1h/24h order-flow buy/sell skew.
3. **Cross-Asset Regime & RWA Calibration** — Computes a real **168-hour hourly log-return Pearson correlation matrix**, annualized realized volatility, and **β vs SOL** across Solana Crypto, Tokenized Stocks (`tokenized-stock`), and Tokenized Gold (`tokenized-gold`), alongside live **CoinGecko Trending RWA benchmark vs on-chain spot spreads (bps)**.
4. **Live 48h OHLCV Microstructure Audit** — Inspects hourly OHLCV candles on top candidates (or any user-queried Solana pool/mint) to compute VWAP proxy deviation, max window drawdown, hourly volatility, range expansion ratio, and trend bias (`ACCUMULATION`, `DISTRIBUTION`, `CONSOLIDATION`, `VOLATILE_WHIPSAW`).
5. **Due-Diligence Brief Synthesis** — Emits structured, citation-backed **Markdown + JSON** research memos (deterministic quant engine built-in; optional OpenAI-compatible LLM narrative enrichment via `LLM_API_KEY`).

---

## Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    CoinGecko API + GeckoTerminal Solana                 │
│  /networks/solana/{trending_pools,new_pools,pools,pools/:addr/ohlcv}    │
│  /search/pools?network=solana  |  /api/v3/{coins/markets,search/trending,global} │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │
                  ┌─────────────────▼─────────────────┐
                  │  CoinGeckoLongTailClient (SWR)    │
                  │  • Rate-paced request queue       │
                  │  • In-memory + localStorage cache │
                  │  • HTTP 429 retry/backoff         │
                  │  • Zero-key public | Demo | Pro   │
                  └─────────────────┬─────────────────┘
                                    │
          ┌─────────────────────────┼─────────────────────────┐
          ▼                         ▼                         ▼
┌───────────────────┐     ┌───────────────────┐     ┌───────────────────┐
│  Web Mission UI   │     │  Autonomous CLI   │     │   MCP Server      │
│  (React + Vite)   │     │  (npm run agent)  │     │  (npm run mcp)    │
│ • 5-Stage Trace   │     │ • scan --out .md  │     │ • JSON-RPC 2.0    │
│ • Long-Tail Radar │     │ • audit <query>   │     │ • 5 live tools    │
│ • OHLCV Candles   │     │ • regime          │     │ • Claude / Cursor │
│ • Corr Heatmap    │     │ • search <query>  │     │ • Agent SKILL.md  │
│ • Brief Studio    │     └───────────────────┘     └───────────────────┘
│ • MCP Sandbox     │
└───────────────────┘
```

---

## Verified Live CoinGecko API Endpoints Used

| Data Domain | Endpoint |
| --- | --- |
| Solana Trending DEX Pools | `GET https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?include=base_token,quote_token,dex` |
| Solana Newly Launched Pools | `GET https://api.geckoterminal.com/api/v2/networks/solana/new_pools?include=base_token,quote_token,dex` |
| Solana Top Liquidity Pools | `GET https://api.geckoterminal.com/api/v2/networks/solana/pools?include=base_token,quote_token,dex` |
| Solana Pool Search (Tokens / xStocks / Mints) | `GET https://api.geckoterminal.com/api/v2/search/pools?query={q}&network=solana&include=base_token,quote_token,dex` |
| Live Pool Hourly OHLCV Candles | `GET https://api.geckoterminal.com/api/v2/networks/solana/pools/{address}/ohlcv/hour?aggregate=1&limit=48` |
| Solana & Core Crypto 7d Hourly Sparklines | `GET https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=solana,bitcoin,ethereum,jupiter-exchange-solana,raydium,jito-governance-token&sparkline=true&price_change_percentage=24h,7d` |
| Tokenized Stocks (`xStocks` / `bStocks`) | `GET https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&category=tokenized-stock&sparkline=true&price_change_percentage=24h,7d` |
| Tokenized Gold / Commodities | `GET https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&category=tokenized-gold&sparkline=true&price_change_percentage=24h,7d` |
| Trending RWAs (Benchmark vs Spot Spread) | `GET https://api.coingecko.com/api/v3/search/trending` |
| Global Crypto Regime Telemetry | `GET https://api.coingecko.com/api/v3/global` |

---

## Quick Start (Zero API Key Required)

```bash
npm install
npm run dev
```

Open `http://localhost:5173` — TAILHAWK immediately executes a live 5-stage autonomous Solana sweep with real CoinGecko API data.

### Optional: Upgrade to CoinGecko Demo / Pro Key
Copy `.env.example` to `.env` (never commit `.env`):
```bash
cp .env.example .env
# Set COINGECKO_API_KEY and COINGECKO_API_TIER=demo (or pro)
```
In the web UI, you can also test a personal Demo/Pro key in memory via **MCP & Agent Ops → CoinGecko API Mode** (session-only; never persisted or bundled).

---

## Autonomous CLI Usage

```bash
# Run full 5-stage Solana long-tail sweep & write Markdown research brief
npm run agent -- scan --out reports/brief.md

# Deep microstructure + 48h OHLCV audit on any Solana pool, ticker, or tokenized stock
npm run agent -- audit NVDA

# Print live 168h Cross-Asset Pearson Correlation Matrix (Crypto x Stocks x Gold)
npm run agent -- regime

# Search live Solana pools with risk & opportunity scores
npm run agent -- search JUP --limit 8
```

---

## Model Context Protocol (MCP) Server

Run the stdio JSON-RPC 2.0 MCP server:
```bash
npm run mcp
```

Add to Claude Desktop / Cursor / OpenClaw MCP settings:
```json
{
  "mcpServers": {
    "tailhawk-solana": {
      "command": "npm",
      "args": ["run", "--silent", "mcp"],
      "cwd": "/absolute/path/to/coingecko-solana-hackathon-2026"
    }
  }
}
```

**Exposed MCP Tools:**
1. `scan_solana_long_tail` — Live scored scan of trending/new/top Solana pools
2. `audit_solana_pool` — Deep 6-factor risk + 48h OHLCV audit on any Solana query or address
3. `analyze_cross_asset_regime` — 168h hourly correlation matrix + Trending RWA spreads
4. `generate_research_brief` — Complete 5-stage autonomous due-diligence brief
5. `search_solana_pools` — Scored Solana pool search across DEXes

See [`SKILL.md`](./SKILL.md) for the portable Agent Skill specification.

---

## Build & Verification

```bash
npm run typecheck   # Strict TypeScript check
npm run build       # Production Vite bundle (dist/)
npm run smoke       # Live API + 5-stage sweep + NVDA audit + stdio MCP verification
```

---

## Deploy Live Demo (Vercel — 60 Seconds)

`vercel.json` is pre-configured for SPA routing and zero-key client-side live execution:
```bash
npx vercel --prod
```
Or connect the GitHub repository directly in Vercel (`Build Command: npm run build`, `Output Directory: dist`).

---

## Attribution & License

- **Data by CoinGecko API** — All market, on-chain Solana DEX pool, OHLCV, tokenized equity, tokenized commodity, and RWA telemetry is powered by CoinGecko API / GeckoTerminal.
- Licensed under the **MIT License** — see [`LICENSE`](./LICENSE).
- Disclaimer: TAILHAWK is an autonomous quantitative research and analytics platform, not financial advice.
