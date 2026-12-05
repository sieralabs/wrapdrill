# WrapDrill demo captions

Target length: under 3 minutes (2m 43s). Recorded against the live CoinMarketCap-backed console (`https://wrapdrill.sieralabs.com/`) with the on-screen “Live CMC data” status active, followed by live repository source and test verification.

## 00:00–00:20 — Hook: single-issuer & chain failure risk

“Tokenized stock trackers show prices, yet hide single-issuer and chain failure risk. WrapDrill answers one operational question with a single live outage switch. If one issuer or chain halts, which exposures still have verified alternatives?”

## 00:20–00:42 — Real-world utility & live 5-equity watchlist

“Treasury committees and compliance desks cannot afford stranded positions during a halt. With zero login and zero wallet custody, WrapDrill tests five live tokenized equities. Apple, Nvidia, Microsoft, Tesla, and Amazon load with live prices and daily volume.”

## 00:42–01:05 — Live demo: Backed Issuer Outage

“Selecting Backed Issuer Outage simulates removing Backed Assets across every held wrapper. Before and after counts separate unaffected positions from holdings with surviving routes. Apple reroutes to Coinbase on Base, while Tesla reroutes to bStocks on BNB.”

## 01:05–01:26 — Chain policy stress & holes first

“Next, we stress-test chain mandates by comparing broad networks against Ethereum only. When a Solana halt hits an Ethereum-restricted mandate, WrapDrill shows holes first. Tesla turns red with none found, surfacing 80 percent continuity and one gap.”

## 01:26–01:55 — Evidence Drawer, fail-closed Unknown & reset

“Clicking any exposure opens an audit drawer powered strictly by CoinMarketCap identifiers. It records underlying, wrapper, and issuer IDs, contracts, fetch time, and response fields. When evidence is missing, WrapDrill stays fail-closed and reports Unknown without guessing. Flipping the outage switch off restores all five positions to the unaffected baseline.”

## 01:55–02:23 — Code walkthrough & 50/50 Vitest proof

“Inside the backend, isolated server routes keep credentials completely off the browser. The adapter queries the asset map, latest quotes, and info endpoints with 60-second caching. Deterministic rules rank cross-issuer liquidity while excluding Growth-gated market pairs. All 50 unit tests and fixture regression drills pass before container deployment.”

## 02:23–02:43 — Differentiation & live console close

“Unlike static price pages, WrapDrill verifies real exits and supports future treasury alerts. One screen, one switch, and verifiable evidence for every tokenized equity exposure. Try the live continuity console today at wrapdrill.sieralabs.com.”
