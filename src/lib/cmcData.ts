import { EVIDENCE_ENDPOINT, fetchAssetsWithEvidence, fetchStockMap } from "./cmc/adapter";
import type { CmcRefusal, RwaAsset } from "./types";

export interface MarketDataSource {
  assets: RwaAsset[];
  fetchedAt: string;
  mode: "live";
  refusals: CmcRefusal[];
  fields: Record<string, string[]>;
}

const MARKET_CACHE_TTL_MS = 60_000;
const MAX_UNIVERSE_SIZE = 5;
const PREFERRED_STOCK_SYMBOLS = ["NVDA", "AAPL", "MSFT", "TSLA", "AMZN"] as const;

export const liveEndpointFields: Record<string, string[]> = {
  [EVIDENCE_ENDPOINT]: [
    "rwa_id",
    "name",
    "symbol",
    "asset_type",
    "tokens.crypto_id",
    "tokens.issuer_id",
    "tokens.issuer_name",
    "tokens.price",
    "tokens.volume_24h",
    "platform.name",
    "platform.slug",
    "platform.token_address",
  ],
};

interface CacheEntry {
  data: MarketDataSource;
  expiresAt: number;
}

let cacheEntry: CacheEntry | null = null;
let pendingMarketData: Promise<MarketDataSource> | null = null;

function preferredSortIndex(symbol: string): number {
  const index = PREFERRED_STOCK_SYMBOLS.indexOf(symbol as (typeof PREFERRED_STOCK_SYMBOLS)[number]);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

async function selectStockUniverse(): Promise<number[]> {
  const preferred = await fetchStockMap({}, { symbols: [...PREFERRED_STOCK_SYMBOLS] });
  const selected = preferred
    .filter((asset) => asset.hasTokens)
    .sort((left, right) => preferredSortIndex(left.symbol) - preferredSortIndex(right.symbol))
    .slice(0, MAX_UNIVERSE_SIZE);

  if (selected.length >= 3) return selected.map((asset) => asset.rwaId);

  const selectedIds = new Set(selected.map((asset) => asset.rwaId));
  const fallback = await fetchStockMap({}, { limit: 250 });
  for (const asset of fallback) {
    if (!asset.hasTokens || selectedIds.has(asset.rwaId)) continue;
    selected.push(asset);
    selectedIds.add(asset.rwaId);
    if (selected.length === MAX_UNIVERSE_SIZE) break;
  }

  if (selected.length < 3) {
    throw new Error("CoinMarketCap returned fewer than three tokenized stock RWAs for the drill universe");
  }
  return selected.map((asset) => asset.rwaId);
}

async function fetchLiveMarketData(): Promise<MarketDataSource> {
  const rwaIds = await selectStockUniverse();
  const quotes = await fetchAssetsWithEvidence(rwaIds);
  const assets = quotes.assets.filter((asset) => asset.wrappers.length > 0);

  if (assets.length < 3) {
    throw new Error("CoinMarketCap quote evidence returned fewer than three tokenized stock RWAs with wrappers");
  }

  return {
    assets,
    fetchedAt: quotes.fetchedAt,
    mode: "live",
    refusals: [],
    fields: liveEndpointFields,
  };
}

export async function loadMarketData(): Promise<MarketDataSource> {
  const now = Date.now();
  if (cacheEntry && cacheEntry.expiresAt > now) return cacheEntry.data;
  if (pendingMarketData) return pendingMarketData;

  pendingMarketData = fetchLiveMarketData()
    .then((data) => {
      cacheEntry = { data, expiresAt: Date.now() + MARKET_CACHE_TTL_MS };
      return data;
    })
    .finally(() => {
      pendingMarketData = null;
    });

  return pendingMarketData;
}
