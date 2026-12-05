import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../src/app/api/drill/route";
import { CmcApiError, EVIDENCE_ENDPOINT } from "../src/lib/cmc/adapter";
import { loadMarketData } from "../src/lib/cmcData";
import type { RwaAsset, WatchlistItem } from "../src/lib/types";

vi.mock("../src/lib/cmcData", () => ({
  loadMarketData: vi.fn(),
}));

const mockedLoadMarketData = vi.mocked(loadMarketData);

const testAssets: RwaAsset[] = [
  {
    rwaId: 2,
    name: "Nvidia Corp",
    symbol: "NVDA",
    assetType: "stock",
    wrappers: [
      {
        cryptoId: 36992,
        issuerId: "issuer-backed",
        issuerName: "Backed Assets",
        contractAddress: "contract-backed-nvda",
        chain: "solana",
        price: 132.9,
        volume24h: 62_000_000,
      },
      {
        cryptoId: 38093,
        issuerId: "issuer-ondo",
        issuerName: "Ondo Assets",
        contractAddress: "contract-ondo-nvda",
        chain: "ethereum",
        price: 133.9,
        volume24h: 11_000_000,
      },
    ],
  },
  {
    rwaId: 3,
    name: "Apple Inc.",
    symbol: "AAPL",
    assetType: "stock",
    wrappers: [
      {
        cryptoId: 36994,
        issuerId: "issuer-backed",
        issuerName: "Backed Assets",
        contractAddress: "contract-backed-aapl",
        chain: "solana",
        price: 346.4,
        volume24h: 8_000_000,
      },
      {
        cryptoId: 38037,
        issuerId: "issuer-ondo",
        issuerName: "Ondo Assets",
        contractAddress: "contract-ondo-aapl",
        chain: "ethereum",
        price: 346.5,
        volume24h: 1_800_000,
      },
    ],
  },
  {
    rwaId: 14,
    name: "Tesla, Inc.",
    symbol: "TSLA",
    assetType: "stock",
    wrappers: [
      {
        cryptoId: 37004,
        issuerId: "issuer-backed",
        issuerName: "Backed Assets",
        contractAddress: "contract-backed-tsla",
        chain: "solana",
        price: 406,
        volume24h: 16_000_000,
      },
      {
        cryptoId: 38029,
        issuerId: "issuer-ondo",
        issuerName: "Ondo Assets",
        contractAddress: "contract-ondo-tsla",
        chain: "ethereum",
        price: 406.8,
        volume24h: 3_100_000,
      },
    ],
  },
];

const testWatchlist: WatchlistItem[] = [
  { rwaId: 2, chosenCryptoId: 36992, chain: "solana", held: true },
  { rwaId: 3, chosenCryptoId: 36994, chain: "solana", held: true },
  { rwaId: 14, chosenCryptoId: 37004, chain: "solana", held: true },
];

function validPayload() {
  return {
    watchlist: testWatchlist,
    outage: { kind: "issuer", id: "issuer-backed" },
    active: true,
    allowedChains: ["ethereum", "solana"],
  };
}

function requestFor(body: unknown) {
  return new Request("http://localhost/api/drill", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  mockedLoadMarketData.mockReset();
  mockedLoadMarketData.mockResolvedValue({
    assets: testAssets,
    fetchedAt: "2026-12-05T10:35:00.000Z",
    mode: "live",
    refusals: [],
    fields: { [EVIDENCE_ENDPOINT]: ["rwa_id"] },
  });
});

describe("drill API validation", () => {
  it("rejects a null JSON body", async () => {
    const response = await POST(requestFor(null));

    expect(response.status).toBe(400);
  });

  it("rejects non-string allowed-chain entries", async () => {
    const response = await POST(requestFor({ ...validPayload(), allowedChains: [123] }));

    expect(response.status).toBe(400);
  });

  it("rejects more chains than the bounded drill needs", async () => {
    const response = await POST(requestFor({ ...validPayload(), allowedChains: Array.from({ length: 33 }, (_, index) => `chain-${index}`) }));

    expect(response.status).toBe(400);
  });

  it("rejects oversized request bodies", async () => {
    const response = await POST(requestFor({ ...validPayload(), padding: "x".repeat(10_001) }));

    expect(response.status).toBe(413);
  });

  it("does not echo extra input fields in drill results", async () => {
    const payload = validPayload();
    const response = await POST(
      requestFor({
        ...payload,
        outage: { ...payload.outage, unexpectedOutageField: "omit" },
        watchlist: payload.watchlist.map((item) => ({ ...item, unexpectedItemField: "omit" })),
      }),
    );

    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.dataMode).toBe("live");
    expect(result.outage.unexpectedOutageField).toBeUndefined();
    expect(result.exposures[0].item.unexpectedItemField).toBeUndefined();
  });

  it("uses the outage rule engine to find different-issuer alternatives", async () => {
    const response = await POST(requestFor(validPayload()));

    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.after.alternative).toBe(3);
    expect(result.exposures[0].alternative.issuerId).toBe("issuer-ondo");
    expect(result.exposures[0].evidence.endpoint).toContain("/v5/real-world-assets/quotes/latest");
  });

  it("includes bnb alternatives when allowedChains is omitted", async () => {
    const bnbAssets: RwaAsset[] = testAssets.map((asset) => ({
      ...asset,
      wrappers: [
        {
          ...asset.wrappers[0],
          issuerId: "issuer-backed",
          issuerName: "Backed Assets",
          chain: "ethereum",
          contractAddress: `${asset.wrappers[0].contractAddress}-ethereum`,
          price: 100,
          volume24h: 1_000_000,
        },
        {
          ...asset.wrappers[1],
          issuerId: "issuer-ondo",
          issuerName: "Ondo Assets",
          chain: "bnb",
          contractAddress: `${asset.wrappers[1].contractAddress}-bnb`,
          price: 101,
          volume24h: 2_000_000,
        },
      ],
    }));
    mockedLoadMarketData.mockResolvedValueOnce({
      assets: bnbAssets,
      fetchedAt: "2026-12-05T10:35:00.000Z",
      mode: "live",
      refusals: [],
      fields: { [EVIDENCE_ENDPOINT]: ["rwa_id"] },
    });

    const response = await POST(
      requestFor({
        watchlist: bnbAssets.map((asset) => ({
          rwaId: asset.rwaId,
          chosenCryptoId: asset.wrappers[0].cryptoId,
          chain: "ethereum",
          held: true,
        })),
        outage: { kind: "issuer", id: "issuer-backed" },
        active: true,
      }),
    );

    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.after.alternative).toBe(3);
    expect(result.exposures.map((exposure: { alternative: { chain: string | null } | null }) => exposure.alternative?.chain)).toEqual([
      "bnb",
      "bnb",
      "bnb",
    ]);
  });

  it("returns a live-data error without exposing the API key", async () => {
    mockedLoadMarketData.mockRejectedValue(
      new CmcApiError({ endpoint: "/v5/real-world-assets/quotes/latest", status: 429, message: "rate limited" }),
    );

    const response = await POST(requestFor(validPayload()));

    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body.error).toContain("rate limited");
    expect(JSON.stringify(body)).not.toContain("X-CMC_PRO_API_KEY");
  });
});
