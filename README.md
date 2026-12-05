# WrapDrill — by SIERA Labs

[![CI](https://github.com/sieralabs/wrapdrill/actions/workflows/ci.yml/badge.svg)](https://github.com/sieralabs/wrapdrill/actions/workflows/ci.yml)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

![WrapDrill outage drill interface](docs/screenshot.png)

WrapDrill answers one operational question with one switch:

> If one issuer or chain goes down, which of my tokenised-stock exposures still have a CoinMarketCap-tracked alternative?

It is a one-screen outage drill for the CoinMarketCap API Hackathon Round 2, Real World Assets track. There is no login, no wallet connection, and no balance collection.

## What WrapDrill does

- Builds a 3–5 equity watchlist from live tokenized-stock RWAs tracked by CoinMarketCap.
- Lets each equity use its held or planned wrapper and chain.
- Flips exactly one outage switch: remove one issuer **or** one chain.
- Counts unique exposures as **unaffected**, **alternative found**, **none found**, or **unknown**.
- Shows before/after counts with holes first.
- Compares two allowed-chain profiles: Broad chains and Ethereum only.
- Opens an evidence drawer with underlying ID, wrapper crypto ID, issuer ID, contract/network, market signal, fetch time, endpoint, response fields, and API refusals.
- Never infers asset identity from a ticker; matching uses explicit IDs and network metadata.

Only watchlist settings and IDs are stored locally in `localStorage`. Market evidence is not persisted.

## Live data and adapter boundary

The interface uses live CoinMarketCap evidence. It does not substitute synthetic fixtures for market data.

The browser calls only the same-origin Route Handlers at `src/app/api/assets/route.ts` and `src/app/api/drill/route.ts`. Those server routes use `src/lib/cmcData.ts`, which selects five liquid, well-known stock RWAs, caches a live evidence batch for 60 seconds, and calls the server-side adapter in `src/lib/cmc/adapter.ts`. `CMC_API_KEY` is read only in that server-side path and never enters the client bundle.

## CoinMarketCap endpoints

The live drill contract uses these CoinMarketCap API endpoints:

| Endpoint | Purpose in WrapDrill |
| --- | --- |
| `GET /v5/real-world-assets/map` | Resolve tokenized-stock underlyings to immutable CMC `rwa_id` values. |
| `GET /v5/real-world-assets/quotes/latest` | Read same-underlying wrapper IDs, issuer IDs, token prices, and 24h volume. |
| `GET /v2/cryptocurrency/info` | Read contract and platform network metadata for candidate wrappers. |

API refusals such as HTTP 403 or 429 are returned explicitly by the server routes; synthetic data is never substituted for live evidence.

## Run locally

Copy `.env.example` to `.env`, fill in `CMC_API_KEY`, then run:

```bash
npm install
npm run dev
```

Open http://localhost:3000. The interface requires the key because it renders live CoinMarketCap evidence.

## Verify

```bash
npx playwright install chromium
npm run build
npm test
npm run test:e2e
```

The e2e suite uses Playwright and starts its own production server on port 3000, so stop any development server using that port first. It exercises live CoinMarketCap API data and skips when `CMC_API_KEY` is not present. If Chromium is not managed by Playwright on the machine, point `PLAYWRIGHT_CHROME_PATH` at a local Chrome/Chromium executable.

## API feedback note

The public documentation is strong on CMC-ID-first matching. For RWA wrapper resilience checks, the most valuable improvement would be a consistent machine-readable chain/network namespace across `map`, `info`, and `quotes/latest`, plus a clear distinction between missing contract metadata, untracked markets, and plan/key refusals. WrapDrill treats those cases as **unknown** instead of guessing.

## Demo captions

The under-two-minute demo narration is in [CAPTIONS.md](CAPTIONS.md).

## Adapter and rule demo

The server-side CoinMarketCap adapter uses `CMC_API_KEY` from the environment. The key is never hardcoded, committed, or printed. Copy `.env.example` for local development and provide the real key through your local environment or deployment secret store.

Run the deterministic rule-engine regression drill without a key:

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

API refusals such as HTTP 403 or 429 are reported explicitly in the JSON output. The deterministic fixture cases are regression inputs for the rule engine only; they are not used as UI market data, and synthetic data is never substituted for live evidence.

The excluded `/v5/real-world-assets/market-pairs/list` endpoint is Growth-gated and is not called.

## Attribution

Data provided by [CoinMarketCap.com](https://coinmarketcap.com).
