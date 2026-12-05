<div align="center">

# WrapDrill — by SIERA Labs

<p align="center">
  <img src="docs/banner.png" alt="WrapDrill — RWA Outage Continuity Console" width="100%" />
</p>

<p align="center">
  <a href="https://wrapdrill.sieralabs.com"><img src="https://img.shields.io/badge/Live-wrapdrill.sieralabs.com-5eead4" alt="Live" /></a>
  <a href="https://github.com/sieralabs/wrapdrill/actions/workflows/ci.yml"><img src="https://github.com/sieralabs/wrapdrill/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License: MIT" /></a>
  <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-15-black?logo=next.js" alt="Next.js 15" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white" alt="TypeScript" /></a>
  <a href="tests/"><img src="https://img.shields.io/badge/Vitest-50%2F50_passing-10b981?logo=vitest&logoColor=white" alt="Vitest" /></a>
</p>

<p align="center">
  <a href="https://wrapdrill.sieralabs.com">Live Demo</a> ·
  <a href="#why-wrapdrill">Why WrapDrill</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#fail-closed-classification-engine">Fail-Closed Rules</a> ·
  <a href="#coinmarketcap-endpoints">CMC Endpoints</a> ·
  <a href="#verify">Verify</a>
</p>

</div>

---

WrapDrill answers one operational question with one switch:

> If one issuer or chain goes down, which of my tokenized-stock exposures still have a CoinMarketCap-tracked alternative?

Built for the **CoinMarketCap API Hackathon Round 2 (Real World Assets track)** with zero login, zero wallet connection, and zero custody.

---

## Why WrapDrill

Tokenized stocks look diversified — NVDA, AAPL, MSFT, TSLA, and AMZN wrappers across multiple chains and issuers. Yet if one issuer halts mint/redeem, or one network goes offline, seemingly diversified positions can freeze without a liquid escape hatch. Price trackers only quote tickers; they never prove whether you can actually exit.

WrapDrill runs a pre-incident fire drill on a tokenized-equity watchlist using live CoinMarketCap RWA IDs only — never ticker-text guesswork.

| Capability | Price Trackers (CMC / CoinGecko) | Portfolio Trackers (DeBank / Zerion) | WrapDrill (SIERA Labs) |
| :--- | :--- | :--- | :--- |
| **Identity Resolution** | Ticker search & token pages | Wallet balances & ERC-20 heuristics | **Strict ID graph** — matches CMC `rwa_id`, `issuer_id` & contract metadata |
| **Single-Failure Simulation** | Static lists; manual cross-checks | No counterparty or chain outage drill | **1-switch outage drill** across held & planned exposures |
| **Incomplete Metadata Policy** | Displays partial rows silently | Often infers or skips warnings | **Fail-closed `Unknown`** — missing metadata never fakes an exit |
| **Chain Mandate Routing** | Global display filter | Read-only snapshot | **Policy testing** (`Broad chains` vs. `Ethereum only`) |
| **Audit & Custody** | Public quote pages | Requires wallet address tracking | **Per-row Evidence Drawer** + Copy buttons · **zero custody** |

---

## What WrapDrill does

- Builds a **3–5 equity watchlist** (`NVDA`, `AAPL`, `MSFT`, `TSLA`, `AMZN`) from live tokenized-stock RWAs tracked by CoinMarketCap.
- Tracks each equity's chosen wrapper, chain, live price signal, 24h volume, and held/planned state (responsive desktop horizontal cards + mobile bottom navigation `<= 768px`).
- Flips **one outage switch** (`Issuer` or `Chain`) plus 3 instant presets (**Backed Issuer Outage**, **Solana Chain Halt**, **Ethereum-Only Stress**).
- Orders outcomes holes-first (**None found** → **Unknown** → **Alternative found** → **Unaffected**) with before/after deltas and a proportional **Resilience breakdown** bar.
- Compares **Broad chains** (`ethereum`, `solana`, `arbitrum`, `base`, `polygon`, `bnb`, `hyperliquid`) against **Ethereum only** (`ethereum`).
- Opens a per-row **Evidence Drawer** showing `underlyingId`, `wrapperCryptoId`, `issuerId` (copyable), `contractAddress` (copyable), `chain`, `price`, `volume24h`, `fetchedAt`, alternative wrapper details, exact CMC endpoints, returned field list, and explicit API refusals.
- Persists only watchlist settings and IDs in browser `localStorage` (`wrapdrill.settings.v2`). Market evidence is never stored client-side.

## Who relies on WrapDrill

- **Treasury & Risk Committees** — eliminate hidden single-issuer concentration by flipping one switch to verify cross-issuer liquidity before redemptions freeze.
- **Compliance & Execution Desks** — stress-test restricted mandates (`Broad chains` vs. `Ethereum only`) and inspect copyable fallback contracts, prices, and 24h volume.
- **RWA Issuers & CMC Ecosystem Builders** — audit metadata completeness fail-closed; missing contract, issuer, price, or volume fields resolve strictly to **Unknown** with endpoint provenance.

---

## Architecture

Browser requests hit only same-origin Next.js Route Handlers (`GET /api/assets` and `POST /api/drill`). `CMC_API_KEY` stays strictly on the server and never enters the client bundle.

```mermaid
flowchart LR
  UI["Browser Console (WrapDrillApp.tsx)"] -->|"GET /api/assets (no-store)"| AssetsAPI["/api/assets Route Handler"]
  UI -->|"POST /api/drill (max 10 KB JSON)"| DrillAPI["/api/drill Route Handler"]

  AssetsAPI --> Cache["loadMarketData (cmcData.ts) · 60s TTL + single-flight"]
  DrillAPI --> Cache

  Cache --> Adapter["Server CMC Adapter (adapter.ts) · X-CMC_PRO_API_KEY · 10s timeout"]
  Adapter -->|"GET /v5/real-world-assets/map"| CMC["CoinMarketCap Pro API"]
  Adapter -->|"GET /v5/real-world-assets/quotes/latest"| CMC
  Adapter -->|"GET /v2/cryptocurrency/info (chunks of 100)"| CMC

  DrillAPI --> Engine["Fail-Closed Rule Engine (rule.ts)"]
  Engine -->|"Before/After Counts + Verdicts + Evidence"| UI
```

### Server & Validation Guardrails

- **Live Universe Loader (`src/lib/cmcData.ts`):** Resolves up to `5` liquid stock RWAs (`NVDA`, `AAPL`, `MSFT`, `TSLA`, `AMZN`, falling back to `limit=250` stock RWAs if fewer than 3 preferred assets carry tokens), deduplicates concurrent requests via `pendingMarketData`, and caches each live batch for `60_000 ms`.
- **Bounded Drill API (`src/app/api/drill/route.ts`):** Streams requests with a `10_000` byte cap (`HTTP 413`), requires 3–5 valid exposures (`HTTP 400`), caps `allowedChains` at `32` strings (defaulting to `["ethereum", "arbitrum", "base", "polygon", "bnb", "bsc", "solana", "hyperliquid"]`), and returns explicit `HTTP 503` (missing `CMC_API_KEY`) or `HTTP 502` (upstream CMC refusal) without synthetic fallback data.

---

## Fail-Closed Classification Engine

Every watchlist item passes through `classifyExposure` and `assessCandidate` in `src/lib/cmc/rule.ts`:

```mermaid
flowchart TD
  Start["Watchlist Item (rwaId, chosenCryptoId, chain)"] --> StockCheck{"Valid CMC stock RWA & chosen wrapper found?"}
  StockCheck -- No --> UnknownA["Unknown (no ticker inference)"]
  StockCheck -- Yes --> ConflictCheck{"Watchlist chain matches contract platform?"}
  ConflictCheck -- No --> UnknownB["Unknown (conflicting metadata)"]
  ConflictCheck -- Yes --> ActiveCheck{"Outage switch active?"}
  ActiveCheck -- No --> UnaffectedA["Unaffected (baseline)"]
  ActiveCheck -- Yes --> AffectedCheck{"Chosen wrapper matches removed issuer or chain?"}
  AffectedCheck -- No --> MissingNet{"Chain outage & chosen chain is null?"}
  MissingNet -- Yes --> UnknownC["Unknown (cannot rule out chain outage)"]
  MissingNet -- No --> UnaffectedB["Unaffected"]
  AffectedCheck -- Yes --> CandidateEval["Check same-rwaId candidates: different issuer, allowed chain, contract, price > 0, vol > 0"]
  CandidateEval --> PassCheck{"At least 1 candidate passes?"}
  PassCheck -- Yes --> Alt["Alternative found (ranked by 24h volume desc, price desc)"]
  PassCheck -- No --> MissingCheck{"Any candidate missing metadata?"}
  MissingCheck -- Yes --> UnknownD["Unknown (missing evidence could change verdict)"]
  MissingCheck -- No --> NoneFound["None found (all candidates ruled out)"]
```

---

## CoinMarketCap endpoints

| Endpoint | Purpose in WrapDrill | Adapter Behavior |
| :--- | :--- | :--- |
| `GET /v5/real-world-assets/map` | Resolve tokenized-stock underlyings to immutable CMC `rwa_id` values | Filters `asset_type === "stock"` & `has_tokens === true` |
| `GET /v5/real-world-assets/quotes/latest` | Read same-underlying `crypto_id`, `issuer_id`, `issuer_name`, `price`, `volume_24h` | Preserves `null` for absent metrics (never coerces to `0`) |
| `GET /v2/cryptocurrency/info` | Read documented `platform.slug`, `platform.name`, and `platform.token_address` | Queries chunks of `100` IDs (`skip_invalid=true`), verifies key vs. `info.id` |

> Upstream refusals (`403`, `429`, etc.) are surfaced verbatim via `CmcApiError` without exposing `X-CMC_PRO_API_KEY`. The Growth-gated `/v5/real-world-assets/market-pairs/list` endpoint is intentionally **excluded**.

---

## Repository structure

```text
wrapdrill/
├── src/
│   ├── app/
│   │   ├── api/assets/route.ts      # GET /api/assets (live 5-equity CMC batch)
│   │   ├── api/drill/route.ts       # POST /api/drill (bounded rule evaluation)
│   │   ├── favicon.ico              # 32x32 app icon
│   │   ├── icon.svg                 # Vector shield-node emblem
│   │   ├── globals.css              # Obsidian UI theme & mobile bottom nav
│   │   ├── layout.tsx               # Inter + JetBrains Mono fonts & metadata
│   │   └── page.tsx                 # Console entrypoint
│   ├── components/
│   │   ├── EvidenceDrawer.tsx       # Audit provenance drawer + Copy actions
│   │   ├── OutcomeSummary.tsx       # KPI count cards & verdict badges
│   │   └── WrapDrillApp.tsx         # Watchlist, presets, switch & readout UI
│   └── lib/
│       ├── cmc/adapter.ts           # Server-only CMC HTTP client & normalizers
│       ├── cmc/adapter.test.ts      # 21 adapter & normalization unit tests
│       ├── cmc/cli.ts               # Deterministic fixture & live CLI drill
│       ├── cmc/fixtures.ts          # Regression fixtures for rule engine only
│       ├── cmc/rule.ts              # Fail-closed outage classification engine
│       ├── cmc/rule.test.ts         # 20 rule engine unit tests
│       ├── cmcData.ts               # 60s cached stock RWA loader
│       └── types.ts                 # Shared TypeScript contracts
├── tests/
│   ├── api.test.ts                  # 7 API validation & error boundary tests
│   └── components.test.ts           # 2 OutcomeSummary component tests
├── e2e/wrapdrill.spec.ts            # Live Playwright E2E suite (CMC_API_KEY)
├── docs/banner.png                  # Live console screenshot
├── CAPTIONS.md                      # Under-3-minute demo script
└── Dockerfile                       # Multi-stage node:24-alpine production build
```

---

## Run locally

Copy `.env.example` to `.env`, add your Startup-tier `CMC_API_KEY`, and run:

```bash
cp .env.example .env
# Add CMC_API_KEY=... inside .env

npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Production Docker build

```bash
docker build -t wrapdrill:latest .
docker run -d --name wrapdrill -p 3000:3000 --env-file .env wrapdrill:latest
```

---

## Verify

```bash
npm run build        # Next.js 15 production build + strict TypeScript + lint
npm test             # 50 Vitest specs across 4 test files
npm run demo         # Deterministic rule-engine regression check (no API key required)
```

For end-to-end browser tests against live CoinMarketCap data (stop any server on port `3000` first):

```bash
npx playwright install chromium
npm run test:e2e
```

If Chromium is not managed by Playwright, set `PLAYWRIGHT_CHROME_PATH` to a local Chrome/Chromium executable. Export `CMC_API_KEY` before running `npm run demo` to also include a live drill check alongside fixtures.

---

## Demo captions

The under-three-minute demo narration is in [CAPTIONS.md](CAPTIONS.md).

## API feedback note

CoinMarketCap's `rwa_id`-first data model makes deterministic cross-issuer wrapper matching possible without fragile ticker parsing. For operational resilience checks, the highest-value improvement would be a uniform machine-readable network identifier shared across `map`, `quotes/latest`, and `info`, alongside explicit status codes distinguishing missing contract metadata from untracked venues and plan/key refusals. WrapDrill resolves those cases fail-closed as **Unknown**.

## Attribution

Data provided by [CoinMarketCap.com](https://coinmarketcap.com).

## License

MIT — see [LICENSE](LICENSE).
