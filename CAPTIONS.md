# WrapDrill demo captions

Target length: under 2 minutes. Use live data when the adapter lane is merged; if recording before then, state fixture mode aloud and keep the on-screen fixture label visible.

## 00:00–00:12 — Question and setup

“WrapDrill answers one resilience question: if one issuer or chain goes down, which tokenised-stock exposures still have a CoinMarketCap-tracked alternative? This seeded profile has five equities, each with a held or planned wrapper and chain. There is no login, no wallet, and no balance input.”

## 00:12–00:28 — Flip the switch on live data

“I remove one issuer with this single outage switch. The before and after counts change immediately: unaffected, alternative found, none found, and unknown. Holes are shown first, so the exposure with no surviving wrapper is impossible to miss.”

## 00:28–00:48 — Compare allowed-chain profiles

“Now I remove one chain instead. With the broad EVM profile, WrapDrill finds two alternatives. With the Ethereum-only profile, only one alternative survives. This is the difference chain policy makes before an incident happens.”

## 00:48–01:12 — Open an alternative’s evidence

“For this exposure, WrapDrill found an alternative. The evidence drawer shows the underlying ID, wrapper crypto ID, issuer ID, contract, network, price and volume signals, the exact endpoint, response fields, and the fetch time — explicitly labeled as fetch time.”

## 01:12–01:30 — Unsupported or unknown case

“This exposure remains unknown because the selected wrapper is missing market or network evidence. WrapDrill does not infer identity from the ticker and does not turn missing evidence into a false alternative.”

## 01:30–01:55 — Sanitized real request and response

“Finally, this is the sanitized live request and response shape behind the drill. The API key remains server-side and is redacted; the response is matched by immutable CoinMarketCap IDs, never by ticker text.”

```http
GET /public-api/v3/cryptocurrency/quotes/latest?id=<cmc-wrapper-id> HTTP/1.1
Host: pro-api.coinmarketcap.com
X-CMC_PRO_API_KEY: <redacted-when-a-key-is-used>
```

```json
{
  "data": [
    {
      "id": "<cmc-wrapper-id>",
      "symbol": "<response-symbol>",
      "quote": {
        "USD": {
          "price": "<redacted-for-caption>",
          "volume_24h": "<redacted-for-caption>",
          "last_updated": "<response-fetch-time>"
        }
      }
    }
  ],
  "status": {
    "timestamp": "<response-time>",
    "error_code": 0,
    "error_message": null
  }
}
```

“One screen, one switch, and evidence for every outcome. Data provided by CoinMarketCap.com.”
