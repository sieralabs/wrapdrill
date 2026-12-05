import { describe, expect, it } from "vitest";
import {
  CmcApiError,
  fetchAssetsWithEvidence,
  fetchCryptocurrencyPlatformInfo,
  fetchIssuerRoster,
  fetchLatestRwaQuotes,
  normalizeCryptocurrencyInfoResponse,
  normalizeRwaQuotesResponse,
} from "./adapter";

function response(status: number, body: unknown, statusText = ""): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { "content-type": "application/json" },
  });
}

const okStatus = { timestamp: "2026-03-05T22:43:48.471Z", error_code: 0, error_message: "" };

describe("CMC adapter", () => {
  it("normalizes the documented RWA quotes response shape", () => {
    const assets = normalizeRwaQuotesResponse({
      data: {
        rwa_assets: [
          {
            name: "Nvidia Corp",
            symbol: "NVDA",
            rwa_id: 2,
            asset_type: "stock",
            tokens: [
              {
                crypto_id: 9001,
                issuer_id: 10,
                issuer_name: "Ondo Finance",
                price: 178.42,
                volume_24h: 1250000,
              },
            ],
          },
        ],
      },
      status: okStatus,
    });

    expect(assets).toHaveLength(1);
    expect(assets[0].rwaId).toBe(2);
    expect(assets[0].wrappers[0]).toMatchObject({
      cryptoId: 9001,
      issuerId: 10,
      issuerName: "Ondo Finance",
      price: 178.42,
      volume24h: 1250000,
      contractAddress: null,
      chain: null,
    });
  });

  it("preserves opaque hexadecimal issuer IDs returned by the live RWA API", () => {
    const assets = normalizeRwaQuotesResponse({
      data: {
        rwa_assets: [
          {
            name: "Nvidia Corp",
            symbol: "NVDA",
            rwa_id: 2,
            asset_type: "stock",
            tokens: [
              {
                crypto_id: 9001,
                issuer_id: "68904c24aaaa55bb91a634f4",
                issuer_name: "Paxos",
                price: 178.42,
                volume_24h: 1250000,
              },
            ],
          },
        ],
      },
      status: okStatus,
    });

    expect(assets[0].wrappers[0].issuerId).toBe("68904c24aaaa55bb91a634f4");
  });

  it("preserves missing issuer IDs as missing evidence instead of aborting normalization", () => {
    const assets = normalizeRwaQuotesResponse({
      data: {
        rwa_assets: [
          {
            name: "Nvidia Corp",
            symbol: "NVDA",
            rwa_id: 2,
            asset_type: "stock",
            tokens: [
              {
                crypto_id: 9001,
                issuer_id: null,
                issuer_name: null,
                price: 178.42,
                volume_24h: 1250000,
              },
            ],
          },
        ],
      },
      status: okStatus,
    });

    expect(assets[0].wrappers[0].issuerId).toBeNull();
  });

  it("normalizes platform metadata from keyed and array-valued cryptocurrency/info responses", () => {
    const metadata = normalizeCryptocurrencyInfoResponse({
      data: {
        "9001": {
          id: 9001,
          platform: { name: "Ethereum", slug: "ethereum", token_address: "0xabc" },
        },
        "9002": [
          {
            id: 9002,
            platform: { name: "Base", slug: "base", token_address: "0xdef" },
          },
        ],
      },
      status: okStatus,
    });

    expect(metadata.get(9001)).toEqual({ contractAddress: "0xabc", chain: "ethereum" });
    expect(metadata.get(9002)).toEqual({ contractAddress: "0xdef", chain: "base" });
  });

  it("rejects malformed wrapper token entries instead of silently discarding candidate evidence", () => {
    expect(() =>
      normalizeRwaQuotesResponse({
        data: {
          rwa_assets: [
            {
              rwa_id: 2,
              asset_type: "stock",
              tokens: [null],
            },
          ],
        },
        status: okStatus,
      }),
    ).toThrow("malformed wrapper token entry");
  });

  it("ignores non-stock assets in quote evidence instead of mislabeling them", () => {
    const assets = normalizeRwaQuotesResponse({
      data: {
        rwa_assets: [
          {
            name: "Gold",
            symbol: "GOLD",
            rwa_id: 1,
            asset_type: "commodity",
            tokens: [],
          },
        ],
      },
      status: okStatus,
    });

    expect(assets).toEqual([]);
  });

  it("surfaces string-valued CMC application error codes", async () => {
    const fetcher = async () =>
      response(200, {
        data: null,
        status: { error_code: "1006", error_message: "plan does not include this endpoint" },
      });

    await expect(fetchLatestRwaQuotes([2], { apiKey: "test-key", fetcher })).rejects.toMatchObject({
      refusal: { status: 1006, message: "plan does not include this endpoint" },
    });
  });

  it("keeps the HTTP refusal status when the error body is JSON null", async () => {
    const fetcher = async () => response(429, null, "Too Many Requests");

    await expect(fetchLatestRwaQuotes([2], { apiKey: "test-key", fetcher })).rejects.toMatchObject({
      refusal: { status: 429 },
    });
  });

  it("parses the documented single-issuer roster response shape", async () => {
    const fetcher = async () =>
      response(200, {
        data: {
          issuer_id: "6a2d54b697c45356b1a634f4",
          name: "Backpack",
          num_tokens: 1,
          tokens: [
            {
              crypto_id: 40238,
              name: "SpaceX tokenized stock (Backpack)",
              symbol: "SPCX",
              rwa_id: 9,
            },
          ],
        },
        status: okStatus,
      });

    await expect(fetchIssuerRoster(["6a2d54b697c45356b1a634f4"], { apiKey: "test-key", fetcher })).resolves.toEqual([
      expect.objectContaining({
        issuerId: "6a2d54b697c45356b1a634f4",
        name: "Backpack",
        tokenCryptoIds: [40238],
      }),
    ]);
  });

  it("uses manual redirects so credentials are not forwarded cross-origin", async () => {
    let redirectMode = "";
    const fetcher = async (_url: string, init: RequestInit) => {
      redirectMode = init.redirect ?? "";
      return response(307, { status: { error_code: 0, error_message: "" } });
    };

    await expect(fetchLatestRwaQuotes([2], { apiKey: "test-key", fetcher })).rejects.toMatchObject({
      refusal: { status: 307 },
    });
    expect(redirectMode).toBe("manual");
  });

  it("rejects conflicting token IDs instead of misattributing platform evidence", () => {
    expect(() =>
      normalizeCryptocurrencyInfoResponse({
        data: {
          "9001": {
            id: 9002,
            platform: { slug: "ethereum", token_address: "0xabc" },
          },
        },
        status: okStatus,
      }),
    ).toThrow("conflicting token ID evidence");
  });

  it("does not combine a platform network with an unrelated fallback contract address", () => {
    const metadata = normalizeCryptocurrencyInfoResponse({
      data: {
        "9001": {
          id: 9001,
          contract_address: "0xunrelated",
          platform: { name: "Ethereum", slug: "ethereum", token_address: null },
        },
      },
      status: okStatus,
    });

    expect(metadata.get(9001)).toEqual({ contractAddress: null, chain: "ethereum" });
  });

  it("surfaces malformed successful envelopes instead of fabricating empty evidence", async () => {
    const fetcher = async () => response(200, null);

    await expect(fetchLatestRwaQuotes([2], { apiKey: "test-key", fetcher })).rejects.toMatchObject({
      refusal: {
        status: 0,
        message: "CoinMarketCap returned a malformed successful response envelope",
      },
    });
  });

  it("follows issuer token pagination before returning the roster", async () => {
    const seenUrls: string[] = [];
    const fetcher = async (url: string) => {
      seenUrls.push(url);
      const page = new URL(url).searchParams.get("start");
      return response(200, {
        data: {
          issuer_id: "issuer-a",
          name: "Paged Issuer",
          has_more: page === "1",
          tokens: [{ crypto_id: page === "1" ? 401 : 402, symbol: `T${page}` }],
        },
        status: okStatus,
      });
    };

    await expect(fetchIssuerRoster(["issuer-a"], { apiKey: "test-key", fetcher })).resolves.toEqual([
      expect.objectContaining({ tokenCryptoIds: [401, 402] }),
    ]);
    expect(seenUrls).toHaveLength(2);
    expect(new URL(seenUrls[1]).searchParams.get("start")).toBe("251");
  });

  it("uses WrapDrill's local combined-evidence fetch time rather than the provider timestamp", async () => {
    const providerTimestamp = "2026-03-05T22:43:48.471Z";
    const fetcher = async (url: string) => {
      if (url.includes("/v5/real-world-assets/quotes/latest")) {
        return response(200, {
          data: {
            rwa_assets: [
              {
                rwa_id: 2,
                asset_type: "stock",
                tokens: [{ crypto_id: 9001, issuer_id: 10, price: 1, volume_24h: 1 }],
              },
            ],
          },
          status: { ...okStatus, timestamp: providerTimestamp },
        });
      }
      return response(200, {
        data: { "9001": { id: 9001, platform: { slug: "ethereum", token_address: "0xabc" } } },
        status: { ...okStatus, timestamp: providerTimestamp },
      });
    };

    const result = await fetchAssetsWithEvidence([2], { apiKey: "test-key", fetcher });

    expect(result.fetchedAt).not.toBe(providerTimestamp);
    expect(Date.parse(result.fetchedAt)).not.toBeNaN();
  });

  it("accepts an explicit empty issuer token inventory as complete evidence", async () => {
    const fetcher = async () =>
      response(200, {
        data: { issuer_id: "issuer-a", name: "Empty Issuer", tokens: [] },
        status: okStatus,
      });

    await expect(fetchIssuerRoster(["issuer-a"], { apiKey: "test-key", fetcher })).resolves.toEqual([
      expect.objectContaining({ tokenCryptoIds: [] }),
    ]);
  });

  it("rejects issuer roster responses that omit usable token inventory evidence", async () => {
    const fetcher = async () => response(200, { data: {}, status: okStatus });

    await expect(fetchIssuerRoster(["issuer-a"], { apiKey: "test-key", fetcher })).rejects.toThrow(
      "no usable token inventory",
    );
  });

  it.each([403, 429])("surfaces HTTP %i refusals explicitly", async (status) => {
    const fetcher = async () =>
      response(status, { status: { error_code: status, error_message: "plan or rate limit refusal" } });

    await expect(fetchLatestRwaQuotes([2], { apiKey: "test-key", fetcher })).rejects.toMatchObject({
      name: "CmcApiError",
      refusal: {
        endpoint: "/v5/real-world-assets/quotes/latest",
        status,
        message: "plan or rate limit refusal",
      },
    });
  });

  it("does not silently substitute data when the key is missing", async () => {
    const fetcher = async () => {
      throw new Error("fetch must not be called");
    };
    const originalKey = process.env.CMC_API_KEY;
    delete process.env.CMC_API_KEY;
    try {
      await expect(fetchLatestRwaQuotes([2], { fetcher })).rejects.toBeInstanceOf(CmcApiError);
    } finally {
      if (originalKey) process.env.CMC_API_KEY = originalKey;
    }
  });

  it("sends the API key only in the CMC header", async () => {
    let seenUrl = "";
    let seenAuthorization = "";
    let seenCmcHeader = "";
    const fetcher = async (url: string, init: RequestInit) => {
      seenUrl = url;
      const headers = new Headers(init.headers);
      seenAuthorization = headers.get("authorization") ?? "";
      seenCmcHeader = headers.get("x-cmc_pro_api_key") ?? "";
      return response(200, { data: {}, status: okStatus });
    };

    await fetchCryptocurrencyPlatformInfo([9001], { apiKey: "test-key", fetcher });

    expect(seenUrl).not.toContain("test-key");
    expect(seenAuthorization).toBe("");
    expect(seenCmcHeader).toBe("test-key");
  });
});
