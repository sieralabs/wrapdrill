// Shared contract for WrapDrill — the adapter lane and the UI lane MUST use
// these types. Do not change these interfaces without coordinating with the
// other lane (via the PR description, so both lanes stay in sync).

export type AssetType = "stock";

export interface Wrapper {
  cryptoId: number;
  issuerId: number | string | null;
  issuerName: string;
  contractAddress: string | null;
  chain: string | null;
  price: number | null;
  volume24h: number | null;
}

export interface RwaAsset {
  rwaId: number;
  name: string;
  symbol: string;
  assetType: AssetType;
  wrappers: Wrapper[];
}

export interface WatchlistItem {
  rwaId: number;
  chosenCryptoId: number;
  chain: string;
  held: boolean;
}

export type OutageKind = "issuer" | "chain";

export interface Outage {
  kind: OutageKind;
  id: string;
}

export type Verdict = "unaffected" | "alternative" | "none" | "unknown";

export interface ExposureEvidence {
  underlyingId: number;
  wrapperCryptoId: number;
  issuerId: number | string | null;
  contractAddress: string | null;
  chain: string | null;
  price: number | null;
  volume24h: number | null;
  fetchedAt: string;
  endpoint: string;
}

export interface ExposureResult {
  item: WatchlistItem;
  verdict: Verdict;
  alternative: Wrapper | null;
  reason: string;
  evidence: ExposureEvidence;
}

export interface DrillCounts {
  unaffected: number;
  alternative: number;
  none: number;
  unknown: number;
}

export interface DrillResult {
  before: DrillCounts;
  after: DrillCounts;
  exposures: ExposureResult[];
  outage: Outage;
  fetchedAt: string;
  endpoints: string[];
}

export interface CmcRefusal {
  endpoint: string;
  status: number;
  message: string;
}
