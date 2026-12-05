import type { CmcRefusal, RwaAsset, WatchlistItem } from "./types";

export const FIXTURE_FETCHED_AT = "2026-12-05T08:15:00.000Z";

export const fixtureAssets: RwaAsset[] = [
  {
    rwaId: 101,
    name: "Tesla, Inc.",
    symbol: "TSLA",
    assetType: "stock",
    wrappers: [
      {
        cryptoId: 900101,
        issuerId: 7101,
        issuerName: "Dinari",
        contractAddress: "fixture-tsla-dinari-arbitrum",
        chain: "arbitrum",
        price: 421.18,
        volume24h: 1_840_000,
      },
      {
        cryptoId: 900102,
        issuerId: 7102,
        issuerName: "Backed Finance",
        contractAddress: "fixture-tsla-backed-base",
        chain: "base",
        price: 420.92,
        volume24h: 760_000,
      },
    ],
  },
  {
    rwaId: 102,
    name: "Apple Inc.",
    symbol: "AAPL",
    assetType: "stock",
    wrappers: [
      {
        cryptoId: 900201,
        issuerId: 7101,
        issuerName: "Dinari",
        contractAddress: "fixture-aapl-dinari-arbitrum",
        chain: "arbitrum",
        price: 247.31,
        volume24h: 1_120_000,
      },
      {
        cryptoId: 900202,
        issuerId: 7103,
        issuerName: "Swarm Markets",
        contractAddress: "fixture-aapl-swarm-polygon",
        chain: "polygon",
        price: 247.02,
        volume24h: 410_000,
      },
    ],
  },
  {
    rwaId: 103,
    name: "NVIDIA Corporation",
    symbol: "NVDA",
    assetType: "stock",
    wrappers: [
      {
        cryptoId: 900301,
        issuerId: 7101,
        issuerName: "Dinari",
        contractAddress: "fixture-nvda-dinari-arbitrum",
        chain: "arbitrum",
        price: 182.44,
        volume24h: 2_260_000,
      },
      {
        cryptoId: 900302,
        issuerId: 7104,
        issuerName: "Ondo Finance",
        contractAddress: "fixture-nvda-ondo-ethereum",
        chain: "ethereum",
        price: 182.19,
        volume24h: 980_000,
      },
    ],
  },
  {
    rwaId: 104,
    name: "Microsoft Corporation",
    symbol: "MSFT",
    assetType: "stock",
    wrappers: [
      {
        cryptoId: 900401,
        issuerId: 7101,
        issuerName: "Dinari",
        contractAddress: "fixture-msft-dinari-arbitrum",
        chain: "arbitrum",
        price: 492.64,
        volume24h: 690_000,
      },
    ],
  },
  {
    rwaId: 105,
    name: "Amazon.com, Inc.",
    symbol: "AMZN",
    assetType: "stock",
    wrappers: [
      {
        cryptoId: 900501,
        issuerId: 7105,
        issuerName: "Meridian fixture issuer",
        contractAddress: null,
        chain: "bsc",
        price: null,
        volume24h: null,
      },
      {
        cryptoId: 900502,
        issuerId: 7102,
        issuerName: "Backed Finance",
        contractAddress: "fixture-amzn-backed-ethereum",
        chain: "ethereum",
        price: 226.41,
        volume24h: 530_000,
      },
    ],
  },
];

export const seededWatchlist: WatchlistItem[] = [
  { rwaId: 101, chosenCryptoId: 900101, chain: "arbitrum", held: true },
  { rwaId: 102, chosenCryptoId: 900202, chain: "polygon", held: true },
  { rwaId: 103, chosenCryptoId: 900301, chain: "arbitrum", held: true },
  { rwaId: 104, chosenCryptoId: 900401, chain: "arbitrum", held: false },
  { rwaId: 105, chosenCryptoId: 900501, chain: "bsc", held: true },
];

export const fixtureRefusals: CmcRefusal[] = [
  {
    endpoint: "/v3/cryptocurrency/quotes/latest",
    status: 403,
    message:
      "Synthetic fixture example: a plan or key refusal would be shown here verbatim. This is not a live API response.",
  },
];

export const endpointFields: Record<string, string[]> = {
  "/v1/cryptocurrency/map": ["id", "name", "symbol", "platform", "token_address", "is_active"],
  "/v2/cryptocurrency/info": ["id", "contract_address", "platform", "urls", "description"],
  "/v3/cryptocurrency/quotes/latest": ["id", "quote.USD.price", "quote.USD.volume_24h", "last_updated"],
};
