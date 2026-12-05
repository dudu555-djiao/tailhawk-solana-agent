---
name: tailhawk-solana-research
description: Autonomous Solana long-tail pool surveillance, wash-trading/rug-risk auditing, and cross-asset tokenized stock/commodity correlation research powered by CoinGecko API.
---

# TAILHAWK Solana Long-Tail Agent Skill

Use this skill when an autonomous AI agent needs to discover, audit, or produce due-diligence briefs on Solana long-tail DEX pools, tokenized equities (xStocks/bStocks), or tokenized commodities using live CoinGecko API data.

## Capabilities
1. **Long-Tail Surveillance**: Scan Solana trending, newly deployed, and top DEX pools (`Raydium`, `PumpSwap`, `Meteora`, `Orca`).
2. **6-Factor Rug & Wash-Trading Risk Audit**: Quantify micro-liquidity traps, FDV-to-liquidity overhang, `tx / unique_trader` wash signatures, V/L churn anomalies, launch-window risk, and order-flow skew.
3. **48h OHLCV Microstructure Inspection**: Compute live VWAP proxy deviation, max window drawdown, realized hourly volatility, and range expansion.
4. **Cross-Asset Regime Calibration**: Compute 168-hour hourly log-return Pearson correlations across Solana Crypto, Tokenized Equities, and Tokenized Gold, plus live CoinGecko Trending RWA benchmark vs on-chain spot spreads.

## MCP Server Setup
```json
{
  "mcpServers": {
    "tailhawk-solana": {
      "command": "npm",
      "args": ["run", "--silent", "mcp"],
      "cwd": "/path/to/coingecko-solana-hackathon-2026"
    }
  }
}
```

## CLI Usage
- Full autonomous sweep: `npm run agent -- scan --out reports/brief.md`
- Audit specific pool/ticker: `npm run agent -- audit NVDA`
- Cross-asset correlation regime: `npm run agent -- regime`

## Attribution Requirement
All outputs generated from TAILHAWK tools MUST retain the attribution line: **Data by CoinGecko API**.
