# WrapDrill demo captions

Target length: under 2 minutes. Use live data when the adapter lane is merged; if recording before then, state fixture mode aloud and keep the on-screen fixture label visible.

## 00:00–00:12 — Question and setup

“WrapDrill answers one resilience question: if one issuer or chain goes down, which tokenised-stock exposures still have a CoinMarketCap-tracked alternative? This seeded profile has five equities, each with a held or planned wrapper and chain. There is no login, no wallet, and no balance input.”

## 00:12–00:28 — Flip the outage switch

“With the fixture label visible, I first reset the switch off, then turn it on to remove one issuer. The before and after counts change immediately: unaffected, alternative found, none found, and unknown. Holes are shown first, so the exposure with no surviving wrapper is impossible to miss.”

## 00:28–00:48 — Compare allowed-chain profiles

“Now I remove one chain instead. With the broad EVM profile, WrapDrill finds two alternatives. With the Ethereum-only profile, only one alternative survives. This is the difference chain policy makes before an incident happens.”

## 00:48–01:12 — Open an alternative’s evidence

“For this exposure, WrapDrill found an alternative. The main evidence grid describes the selected wrapper: underlying ID, wrapper crypto ID, issuer ID, contract, network, price and volume signals, exact endpoint, response fields, and fetch time — explicitly labeled as fetch time. The alternative box separately identifies the surviving wrapper’s issuer ID, crypto ID, contract, network, and market signals.”

## 01:12–01:30 — Unsupported or unknown case

“This exposure remains unknown because the selected wrapper is missing market or network evidence. WrapDrill does not infer identity from the ticker and does not turn missing evidence into a false alternative.”

## 01:30–01:55 — Sanitized real request and response

“Finally, this is a real keyless public request and response captured for the demo. When a keyed adapter plan is used, the key remains server-side and is redacted; the response is matched by immutable CoinMarketCap IDs, never by ticker text.”

```http
GET /public-api/v3/cryptocurrency/quotes/latest?id=37004 HTTP/1.1
Host: pro-api.coinmarketcap.com
```

```json
{
  "data": [
    {
      "id": 37004,
      "name": "Tesla tokenized stock (xStock)",
      "symbol": "TSLAX",
      "last_updated": "2026-12-05T08:42:07.089Z",
      "quote": [
        {
          "id": 2781,
          "symbol": "USD",
          "price": 408.9927682968746,
          "volume_24h": 16728993.018649839,
          "last_updated": "2026-12-05T08:41:02.000Z"
        }
      ]
    }
  ],
  "status": {
    "timestamp": "2026-12-05T08:42:09.857Z",
    "error_code": "0",
    "error_message": "",
    "elapsed": 5,
    "credit_count": 1
  }
}
```

“One screen, one switch, and evidence for every outcome. Data provided by CoinMarketCap.com.”
