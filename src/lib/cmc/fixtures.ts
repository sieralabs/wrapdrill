import type { Outage, RwaAsset, WatchlistItem } from "../types";
import {
  mergePlatformMetadata,
  normalizeCryptocurrencyInfoResponse,
  normalizeRwaQuotesResponse,
} from "./adapter";

const fetchedAt = "2026-03-05T22:43:48.471Z";

function status() {
  return {
    timestamp: fetchedAt,
    error_code: 0,
    error_message: "",
    elapsed: 10,
    credit_count: 1,
    notice: "",
  };
}

export const fixtureMapResponse = {
  data: {
    rwa_assets: [
      {
        name: "Nvidia Corp",
        symbol: "NVDA",
        slug: "nvidia",
        rwa_id: 2,
        asset_type: "stock",
        rwa_rank: 2,
        has_tokens: true,
      },
      {
        name: "Apple Inc",
        symbol: "AAPL",
        slug: "apple",
        rwa_id: 101,
        asset_type: "stock",
        rwa_rank: 101,
        has_tokens: true,
      },
      {
        name: "Tesla Inc",
        symbol: "TSLA",
        slug: "tesla",
        rwa_id: 102,
        asset_type: "stock",
        rwa_rank: 102,
        has_tokens: true,
      },
      {
        name: "Microsoft Corp",
        symbol: "MSFT",
        slug: "microsoft",
        rwa_id: 103,
        asset_type: "stock",
        rwa_rank: 103,
        has_tokens: true,
      },
    ],
    total_size: 4,
    has_more: false,
  },
  status: status(),
};

const baseAssets = [
  {
    name: "Nvidia Corp",
    symbol: "NVDA",
    slug: "nvidia",
    rwa_id: 2,
    asset_type: "stock",
    rwa_rank: 2,
    has_tokens: true,
    average_tokenized_price: 178.46,
    tokenized_market_cap: 51200000,
    tokenized_volume_24h: 2080000,
    tokens: [
      {
        symbol: "NVDAon",
        name: "Nvidia Ondo Tokenized Stock",
        crypto_id: 9001,
        issuer_id: 10,
        issuer_name: "Ondo Finance",
        price: 178.42,
        volume_24h: 1250000,
        market_cap: 30100000,
      },
      {
        symbol: "xNVDA",
        name: "Nvidia xStock",
        crypto_id: 9002,
        issuer_id: 20,
        issuer_name: "Backed Assets",
        price: 178.51,
        volume_24h: 830000,
        market_cap: 21100000,
      },
    ],
    tradfi_markets: [],
  },
  {
    name: "Apple Inc",
    symbol: "AAPL",
    slug: "apple",
    rwa_id: 101,
    asset_type: "stock",
    rwa_rank: 101,
    has_tokens: true,
    average_tokenized_price: 232.1,
    tokenized_market_cap: 18400000,
    tokenized_volume_24h: 610000,
    tokens: [
      {
        symbol: "AAPLon",
        name: "Apple Ondo Tokenized Stock",
        crypto_id: 9011,
        issuer_id: 10,
        issuer_name: "Ondo Finance",
        price: 232.08,
        volume_24h: 410000,
        market_cap: 12100000,
      },
      {
        symbol: "AAPLx",
        name: "Apple xStock",
        crypto_id: 9012,
        issuer_id: 20,
        issuer_name: "Backed Assets",
        price: 232.13,
        volume_24h: 200000,
        market_cap: 6300000,
      },
    ],
    tradfi_markets: [],
  },
  {
    name: "Tesla Inc",
    symbol: "TSLA",
    slug: "tesla",
    rwa_id: 102,
    asset_type: "stock",
    rwa_rank: 102,
    has_tokens: true,
    average_tokenized_price: 249.7,
    tokenized_market_cap: 22100000,
    tokenized_volume_24h: 1900000,
    tokens: [
      {
        symbol: "TSLAx",
        name: "Tesla xStock",
        crypto_id: 9021,
        issuer_id: 20,
        issuer_name: "Backed Assets",
        price: 249.72,
        volume_24h: 1150000,
        market_cap: 13200000,
      },
      {
        symbol: "TSLAon",
        name: "Tesla Ondo Tokenized Stock",
        crypto_id: 9022,
        issuer_id: 10,
        issuer_name: "Ondo Finance",
        price: 249.68,
        volume_24h: 750000,
        market_cap: 8900000,
      },
    ],
    tradfi_markets: [],
  },
  {
    name: "Microsoft Corp",
    symbol: "MSFT",
    slug: "microsoft",
    rwa_id: 103,
    asset_type: "stock",
    rwa_rank: 103,
    has_tokens: true,
    average_tokenized_price: 428.4,
    tokenized_market_cap: 9800000,
    tokenized_volume_24h: 390000,
    tokens: [
      {
        symbol: "MSFTon",
        name: "Microsoft Ondo Tokenized Stock",
        crypto_id: 9031,
        issuer_id: 10,
        issuer_name: "Ondo Finance",
        price: 428.4,
        volume_24h: 250000,
        market_cap: 7200000,
      },
      {
        symbol: "MSFTx",
        name: "Microsoft xStock",
        crypto_id: 9032,
        issuer_id: 20,
        issuer_name: "Backed Assets",
        price: 428.45,
        volume_24h: 140000,
        market_cap: 2600000,
      },
    ],
    tradfi_markets: [],
  },
];

function quotesResponse(volumeOverrides: Record<number, number | null>) {
  return {
    data: {
      rwa_assets: baseAssets.map((asset) => ({
        ...asset,
        tokens: asset.tokens.map((token) => ({
          ...token,
          volume_24h: Object.prototype.hasOwnProperty.call(volumeOverrides, token.crypto_id)
            ? volumeOverrides[token.crypto_id]
            : token.volume_24h,
        })),
      })),
    },
    status: status(),
  };
}

function platform(contractAddress: string | null, slug: string | null, name: string | null) {
  if (!slug && !name) return null;
  return {
    id: 1,
    name,
    symbol: slug?.toUpperCase() ?? null,
    slug,
    token_address: contractAddress,
  };
}

function infoResponse(overrides: Record<number, { contractAddress: string | null; chain: string | null }>) {
  const defaults: Record<number, { contractAddress: string | null; chain: string | null }> = {
    9001: { contractAddress: "0x1000000000000000000000000000000000000001", chain: "ethereum" },
    9002: { contractAddress: "0x2000000000000000000000000000000000000002", chain: "base" },
    9011: { contractAddress: "0x3000000000000000000000000000000000000003", chain: "ethereum" },
    9012: { contractAddress: "0x4000000000000000000000000000000000000004", chain: "ethereum" },
    9021: { contractAddress: "solana-tesla-xstock-fixture-mint", chain: "solana" },
    9022: { contractAddress: "0x5000000000000000000000000000000000000005", chain: "ethereum" },
    9031: { contractAddress: "0x6000000000000000000000000000000000000006", chain: "ethereum" },
    9032: { contractAddress: "0x7000000000000000000000000000000000000007", chain: "base" },
  };
  const merged = { ...defaults, ...overrides };
  return {
    data: Object.fromEntries(
      Object.entries(merged).map(([id, metadata]) => [
        id,
        {
          id: Number(id),
          name: `Fixture token ${id}`,
          symbol: `T${id}`,
          platform: platform(metadata.contractAddress, metadata.chain, metadata.chain),
        },
      ]),
    ),
    status: status(),
  };
}

export const fixtureWatchlist: WatchlistItem[] = [
  { rwaId: 2, chosenCryptoId: 9001, chain: "ethereum", held: true },
  { rwaId: 101, chosenCryptoId: 9011, chain: "ethereum", held: true },
  { rwaId: 102, chosenCryptoId: 9021, chain: "solana", held: true },
  { rwaId: 103, chosenCryptoId: 9031, chain: "ethereum", held: true },
];

export const issuerOutageFixture: Outage = { kind: "issuer", id: "10" };
export const chainOutageFixture: Outage = { kind: "chain", id: "ethereum" };

function assetsFrom(
  quotes: ReturnType<typeof quotesResponse>,
  info: ReturnType<typeof infoResponse>,
): RwaAsset[] {
  return mergePlatformMetadata(
    normalizeRwaQuotesResponse(quotes),
    normalizeCryptocurrencyInfoResponse(info),
  );
}

export function issuerOutageAssets(): RwaAsset[] {
  return assetsFrom(
    quotesResponse({}),
    infoResponse({
      9032: { contractAddress: null, chain: null },
    }),
  ).map((asset) =>
    asset.rwaId === 101
      ? {
          ...asset,
          wrappers: asset.wrappers.map((wrapper) =>
            wrapper.cryptoId === 9012
              ? { ...wrapper, issuerId: 10, issuerName: "Ondo Finance" }
              : wrapper,
          ),
        }
      : asset,
  );
}

export function chainOutageAssets(): RwaAsset[] {
  return assetsFrom(
    quotesResponse({
      9032: 0,
    }),
    infoResponse({}),
  );
}

export const fixtureFetchedAt = fetchedAt;

export const fixtureCases = {
  issuerOutage: {
    label: "issuer outage: one issuer is removed",
    outage: issuerOutageFixture,
    assets: issuerOutageAssets,
    expectedVerdicts: ["alternative", "none", "unaffected", "unknown"],
  },
  chainOutage: {
    label: "chain outage: Ethereum is removed",
    outage: chainOutageFixture,
    assets: chainOutageAssets,
    expectedVerdicts: ["alternative", "none", "unaffected", "none"],
  },
} as const;
