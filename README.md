# WrapDrill — by SIERA Labs

[![CI](https://github.com/sieralabs/wrapdrill/actions/workflows/ci.yml/badge.svg)](https://github.com/sieralabs/wrapdrill/actions/workflows/ci.yml)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

![WrapDrill outage drill interface](docs/screenshot.png)

WrapDrill answers one operational question with one switch:

> If one issuer or chain goes down, which of my tokenised-stock exposures still have a CoinMarketCap-tracked alternative?

It is a one-screen outage drill for the CoinMarketCap API Hackathon Round 2, Real World Assets track. There is no login, no wallet connection, and no balance collection.

## What WrapDrill does

- Builds a 3–5 equity watchlist from a seeded, realistic judge profile.
- Lets each equity use its held or planned wrapper and chain.
- Flips exactly one outage switch: remove one issuer **or** one chain.
- Counts unique exposures as **unaffected**, **alternative found**, **none found**, or **unknown**.
- Shows before/after counts with holes first.
- Compares two allowed-chain profiles: Broad EVM and Ethereum only.
- Opens an evidence drawer with underlying ID, wrapper crypto ID, issuer ID, contract/network, market signal, fetch time, endpoint, response fields, and API refusals.
- Never infers asset identity from a ticker; matching uses explicit IDs and network metadata.

Only watchlist settings and IDs are stored locally in `localStorage`. Market evidence is not persisted.

## Data mode and adapter boundary

This branch is fully fixture-backed because the live adapter lane is not merged on `main` yet. Fixture mode is prominently labeled in the interface and evidence drawer; fixture evidence is synthetic and never stands in for live evidence.

The integration point is `src/lib/cmcData.ts`. The UI calls only the server Route Handler at `src/app/api/drill/route.ts`; the adapter lane can replace the fixture return in `loadMarketData()` with server-side CoinMarketCap calls. `CMC_API_KEY` belongs only in that server-side path and never enters the client bundle.

## CoinMarketCap endpoints

The shared drill contract is designed around these CoinMarketCap API endpoints:

| Endpoint | Purpose in WrapDrill | Documented plan access |
| --- | --- | --- |
| `GET /v1/cryptocurrency/map` | Resolve active tracked assets to immutable CMC IDs, platform metadata, and token addresses. | Basic, Startup, Builder, Growth, Professional, Enterprise; also keyless public API |
| `GET /v2/cryptocurrency/info` | Read static metadata and contract/platform evidence for candidate wrappers. | Basic, Startup, Builder, Growth, Professional, Enterprise; also keyless public API |
| `GET /v3/cryptocurrency/quotes/latest` | Read current price and 24h volume market signals for the selected wrapper and alternatives. | Basic, Startup, Builder, Growth, Professional, Enterprise; also keyless public API |

Fixture mode records these same endpoint paths in evidence so the live adapter can be checked field-by-field when it lands.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

After setup, the single run command is:

```bash
npm run dev
```

## Verify

```bash
npx playwright install chromium
npm run build
npm test
npm run test:e2e
```

The e2e suite uses Playwright and starts its own production server on port 3000, so stop any development server using that port first. If Chromium is not managed by Playwright on the machine, point `PLAYWRIGHT_CHROME_PATH` at a local Chrome/Chromium executable.

## API feedback note

The public documentation is strong on CMC-ID-first matching, and the keyless public API is useful for a hackathon drill. For RWA wrapper resilience checks, the most valuable improvement would be a consistent machine-readable chain/network namespace across `map`, `info`, and `quotes/latest`, plus a clear distinction between missing contract metadata, untracked markets, and plan/key refusals. WrapDrill treats those cases as **unknown** instead of guessing.

## Demo captions

The under-two-minute demo narration is in [CAPTIONS.md](CAPTIONS.md).

## Attribution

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
