# WrapDrill demo captions

Target length: under 2 minutes. Record against the live CoinMarketCap-backed interface with the on-screen “Live CMC data” label visible.

## 00:00–00:12 — Question and setup

“WrapDrill answers one resilience question: if one issuer or chain goes down, which tokenised-stock exposures still have a CoinMarketCap-tracked alternative? This live judge profile has five tokenized-stock RWAs, each with a held or planned wrapper and chain. There is no login, no wallet, and no balance input.”

## 00:12–00:28 — Flip the outage switch

“I first reset the switch off, then turn it on to remove one issuer. The before and after counts change immediately: unaffected, alternative found, none found, and unknown. Holes are shown first, so an exposure with no surviving wrapper is impossible to miss.”

## 00:28–00:48 — Compare allowed-chain profiles

“Now I remove one chain instead. The broad profile can use the major networks returned for these wrappers, while the Ethereum-only profile is deliberately restrictive. This shows the difference chain policy makes before an incident happens.”

## 00:48–01:12 — Open an alternative’s evidence

“For this exposure, WrapDrill found a different-issuer alternative sharing the same CMC underlying ID. The evidence grid records the wrapper crypto ID, issuer ID, contract, network, price and volume signals, exact endpoints, response fields, and fetch time — explicitly labeled as fetch time. The alternative box identifies the surviving wrapper and its market signals.”

## 01:12–01:30 — Unsupported or unknown case

“When contract, network, issuer, price, or volume evidence is missing, WrapDrill can remain unknown. It does not infer identity from the ticker and does not turn missing evidence into a false alternative.”

## 01:30–01:55 — Live request boundary

“Finally, the browser never sees the CoinMarketCap key. It calls same-origin server routes; those routes call the real RWA map, RWA quotes, and cryptocurrency info endpoints, then match exposures by immutable CoinMarketCap IDs, never by ticker text.”

“One screen, one switch, and evidence for every outcome. Data provided by CoinMarketCap.com.”
