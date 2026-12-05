import { endpointFields, fixtureAssets, fixtureRefusals, FIXTURE_FETCHED_AT } from "./fixtures";
import type { CmcRefusal, RwaAsset } from "./types";

export interface MarketDataSource {
  assets: RwaAsset[];
  fetchedAt: string;
  mode: "fixture" | "live";
  refusals: CmcRefusal[];
  fields: Record<string, string[]>;
}

export async function loadMarketData(): Promise<MarketDataSource> {
  // Integration point for the adapter lane: replace this fixture return with the
  // server-side adapter call. CMC_API_KEY must only be read in that server-side path.
  return {
    assets: fixtureAssets,
    fetchedAt: FIXTURE_FETCHED_AT,
    mode: "fixture",
    refusals: fixtureRefusals,
    fields: endpointFields,
  };
}
