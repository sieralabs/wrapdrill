# WrapDrill — by SIERA Labs

Run an outage drill on your tokenised-stock watchlist before you need one.

CoinMarketCap API Hackathon Round 2 — Real World Assets track.

## Adapter and rule demo

The server-side CoinMarketCap adapter uses `CMC_API_KEY` from the environment. The key is never hardcoded, committed, or printed. Copy `.env.example` for local development and provide the real key through your local environment or deployment secret store.

Run the deterministic fixture drill without a key:

```bash
npm run demo
```

When `CMC_API_KEY` is set, the CLI also attempts a live drill using the Startup-tier endpoints. Export it directly or load a copied `.env` file before invoking the demo:

```bash
export CMC_API_KEY=your_key_here
npm run demo

# or, after copying .env.example to .env and filling it in:
set -a
. ./.env
set +a
npm run demo
```
 API refusals such as HTTP 403 or 429 are reported explicitly in the JSON output; synthetic data is never substituted for live evidence.

The excluded `/v5/real-world-assets/market-pairs/list` endpoint is Growth-gated and is not called.

Data provided by [CoinMarketCap.com](https://coinmarketcap.com).
