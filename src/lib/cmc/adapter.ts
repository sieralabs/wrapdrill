import type { CmcRefusal, RwaAsset, Wrapper } from "../types";

const DEFAULT_BASE_URL = "https://pro-api.coinmarketcap.com";

export const CMC_ENDPOINTS = {
  rwaMap: "/v5/real-world-assets/map",
  rwaQuotesLatest: "/v5/real-world-assets/quotes/latest",
  cryptocurrencyInfo: "/v2/cryptocurrency/info",
  issuer: "/v5/real-world-assets/issuers",
  keyInfo: "/v1/key/info",
} as const;

export const EVIDENCE_ENDPOINT =
  "GET /v5/real-world-assets/quotes/latest (fields: rwa_id,name,symbol,asset_type,tokens.crypto_id,tokens.issuer_id,tokens.issuer_name,tokens.price,tokens.volume_24h) + GET /v2/cryptocurrency/info (fields: platform.name,platform.slug,platform.token_address)";

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface CmcAdapterOptions {
  apiKey?: string;
  baseUrl?: string;
  fetcher?: FetchLike;
}

export class CmcApiError extends Error {
  readonly refusal: CmcRefusal;

  constructor(refusal: CmcRefusal) {
    super(`CoinMarketCap request refused on ${refusal.endpoint}: HTTP ${refusal.status} — ${refusal.message}`);
    this.name = "CmcApiError";
    this.refusal = refusal;
  }
}

interface CmcStatus {
  timestamp?: string;
  error_code?: number | string;
  error_message?: string | null;
}

interface CmcEnvelope {
  data?: unknown;
  status?: CmcStatus;
}

export interface RwaMapEntry {
  rwaId: number;
  name: string;
  symbol: string;
  assetType: "stock";
  hasTokens: boolean;
}

export interface PlatformMetadata {
  contractAddress: string | null;
  chain: string | null;
}

export interface QuotesResult {
  assets: RwaAsset[];
  fetchedAt: string;
  endpoint: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function requiredNumber(value: unknown, field: string): number {
  const parsed = asNumber(value);
  if (parsed === null) throw new Error(`CoinMarketCap response is missing numeric ${field}`);
  return parsed;
}

function normalizeChain(value: unknown): string | null {
  const chain = asString(value);
  return chain ? chain.toLowerCase() : null;
}

function endpointUrl(baseUrl: string, endpoint: string, params: Record<string, string>): string {
  const url = new URL(endpoint, baseUrl);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

async function cmcGet(endpoint: string, params: Record<string, string>, options: CmcAdapterOptions = {}): Promise<CmcEnvelope> {
  const apiKey = options.apiKey ?? process.env.CMC_API_KEY;
  if (!apiKey) {
    throw new CmcApiError({ endpoint, status: 0, message: "CMC_API_KEY is not set; live evidence was not fetched" });
  }

  const fetcher = options.fetcher ?? fetch;
  const url = endpointUrl(options.baseUrl ?? DEFAULT_BASE_URL, endpoint, params);
  let response: Response;
  try {
    response = await fetcher(url, {
      headers: {
        Accept: "application/json",
        "X-CMC_PRO_API_KEY": apiKey,
      },
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new CmcApiError({
      endpoint,
      status: 0,
      message: error instanceof Error ? error.message : "network request failed",
    });
  }

  let body: CmcEnvelope = {};
  let validEnvelope = false;
  try {
    const decoded: unknown = await response.json();
    validEnvelope = isRecord(decoded);
    body = validEnvelope ? (decoded as CmcEnvelope) : {};
  } catch {
    body = {};
  }

  if (response.ok && !validEnvelope) {
    throw new CmcApiError({
      endpoint,
      status: 0,
      message: "CoinMarketCap returned a malformed successful response envelope",
    });
  }

  if (!response.ok) {
    throw new CmcApiError({
      endpoint,
      status: response.status,
      message: body.status?.error_message || response.statusText || "request refused",
    });
  }

  const errorCode = Number(body.status?.error_code ?? 0);
  if (Number.isFinite(errorCode) && errorCode !== 0) {
    throw new CmcApiError({
      endpoint,
      status: errorCode,
      message: body.status?.error_message || "CoinMarketCap returned an application error",
    });
  }

  return body;
}

function arrayFromData(data: unknown, key: string): Record<string, unknown>[] {
  if (!isRecord(data)) return [];
  const nested = data[key];
  if (Array.isArray(nested)) return nested.filter(isRecord);
  return Object.values(data)
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .filter(isRecord);
}

export function normalizeRwaMapResponse(body: CmcEnvelope): RwaMapEntry[] {
  return arrayFromData(body.data, "rwa_assets")
    .filter((asset) => asset.asset_type === "stock")
    .map((asset) => ({
      rwaId: requiredNumber(asset.rwa_id, "rwa_id"),
      name: asString(asset.name) ?? "",
      symbol: asString(asset.symbol) ?? "",
      assetType: "stock" as const,
      hasTokens: asset.has_tokens === true,
    }));
}

function normalizeIssuerId(value: unknown): number | string | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return asString(value);
}

function normalizeToken(token: Record<string, unknown>): Wrapper {
  return {
    cryptoId: requiredNumber(token.crypto_id, "tokens[].crypto_id"),
    issuerId: normalizeIssuerId(token.issuer_id),
    issuerName: asString(token.issuer_name) ?? "Unknown issuer",
    contractAddress: null,
    chain: null,
    price: asNumber(token.price),
    volume24h: asNumber(token.volume_24h),
  };
}

export function normalizeRwaQuotesResponse(body: CmcEnvelope): RwaAsset[] {
  return arrayFromData(body.data, "rwa_assets")
    .filter((asset) => asset.asset_type === "stock")
    .map((asset) => ({
      rwaId: requiredNumber(asset.rwa_id, "rwa_id"),
      name: asString(asset.name) ?? "",
      symbol: asString(asset.symbol) ?? "",
      assetType: "stock",
      wrappers: Array.isArray(asset.tokens)
        ? asset.tokens.map((token) => {
            if (!isRecord(token)) throw new Error("CoinMarketCap returned a malformed wrapper token entry");
            return normalizeToken(token);
          })
        : [],
    }));
}

function unwrapInfoRecord(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return isRecord(value[0]) ? value[0] : null;
  return isRecord(value) ? value : null;
}

export function normalizeCryptocurrencyInfoResponse(body: CmcEnvelope): Map<number, PlatformMetadata> {
  const result = new Map<number, PlatformMetadata>();
  if (!isRecord(body.data)) return result;

  for (const [id, raw] of Object.entries(body.data)) {
    const info = unwrapInfoRecord(raw);
    if (!info) continue;
    const keyId = asNumber(id);
    const explicitId = asNumber(info.id);
    if (keyId !== null && explicitId !== null && keyId !== explicitId) {
      throw new Error("CoinMarketCap returned conflicting token ID evidence");
    }
    const cryptoId = explicitId ?? keyId;
    if (cryptoId === null) continue;

    const platform = isRecord(info.platform) ? info.platform : null;
    const fallbackContractAddress =
      (Array.isArray(info.contract_address) ? asString(info.contract_address[0]) : null) ??
      asString(info.contract_address);
    const contractAddress = platform ? asString(platform.token_address) : fallbackContractAddress;
    const chain = normalizeChain(platform?.slug ?? platform?.name);
    result.set(cryptoId, { contractAddress, chain });
  }

  return result;
}

export interface RwaMapQuery {
  symbols?: string[];
  start?: number;
  limit?: number;
}

export async function fetchStockMap(options: CmcAdapterOptions = {}, query: RwaMapQuery = {}): Promise<RwaMapEntry[]> {
  const params: Record<string, string> = { asset_type: "stock" };
  if (query.symbols && query.symbols.length > 0) params.symbol = query.symbols.join(",");
  if (query.start) params.start = String(query.start);
  if (query.limit) params.limit = String(query.limit);
  const body = await cmcGet(CMC_ENDPOINTS.rwaMap, params, options);
  return normalizeRwaMapResponse(body);
}

export async function fetchLatestRwaQuotes(rwaIds: number[], options: CmcAdapterOptions = {}): Promise<QuotesResult> {
  if (rwaIds.length === 0) return { assets: [], fetchedAt: new Date().toISOString(), endpoint: CMC_ENDPOINTS.rwaQuotesLatest };
  const uniqueIds = [...new Set(rwaIds)];
  const assets: RwaAsset[] = [];

  for (let start = 0; start < uniqueIds.length; start += 250) {
    const batch = uniqueIds.slice(start, start + 250);
    const body = await cmcGet(
      CMC_ENDPOINTS.rwaQuotesLatest,
      { rwa_id: batch.join(","), convert: "USD" },
      options,
    );
    assets.push(...normalizeRwaQuotesResponse(body));
  }

  return { assets, fetchedAt: new Date().toISOString(), endpoint: CMC_ENDPOINTS.rwaQuotesLatest };
}

export async function fetchCryptocurrencyPlatformInfo(
  cryptoIds: number[],
  options: CmcAdapterOptions = {},
): Promise<Map<number, PlatformMetadata>> {
  const uniqueIds = [...new Set(cryptoIds)];
  const merged = new Map<number, PlatformMetadata>();
  if (uniqueIds.length === 0) return merged;

  for (let start = 0; start < uniqueIds.length; start += 100) {
    const batch = uniqueIds.slice(start, start + 100);
    const body = await cmcGet(
      CMC_ENDPOINTS.cryptocurrencyInfo,
      { id: batch.join(","), aux: "platform", skip_invalid: "true" },
      options,
    );
    for (const [id, metadata] of normalizeCryptocurrencyInfoResponse(body)) merged.set(id, metadata);
  }

  return merged;
}

export function mergePlatformMetadata(assets: RwaAsset[], metadata: Map<number, PlatformMetadata>): RwaAsset[] {
  return assets.map((asset) => ({
    ...asset,
    wrappers: asset.wrappers.map((wrapper) => {
      const platform = metadata.get(wrapper.cryptoId);
      if (!platform) return wrapper;
      return { ...wrapper, contractAddress: platform.contractAddress, chain: platform.chain };
    }),
  }));
}

export async function fetchAssetsWithEvidence(rwaIds: number[], options: CmcAdapterOptions = {}): Promise<QuotesResult> {
  const quotes = await fetchLatestRwaQuotes(rwaIds, options);
  const cryptoIds = quotes.assets.flatMap((asset) => asset.wrappers.map((wrapper) => wrapper.cryptoId));
  const platformInfo = await fetchCryptocurrencyPlatformInfo(cryptoIds, options);
  return {
    ...quotes,
    assets: mergePlatformMetadata(quotes.assets, platformInfo),
    fetchedAt: new Date().toISOString(),
  };
}

export interface IssuerRosterEntry {
  issuerId: number | string;
  name: string;
  tokenCryptoIds: number[];
  raw: unknown;
}

export async function fetchIssuerRoster(
  issuerIds: Array<number | string>,
  options: CmcAdapterOptions = {},
): Promise<IssuerRosterEntry[]> {
  const roster: IssuerRosterEntry[] = [];
  const limit = 250;

  for (const issuerId of [...new Set(issuerIds)]) {
    let record: Record<string, unknown> = {};
    const tokenCryptoIds = new Set<number>();
    let hasMore = false;

    for (let start = 1; start <= 25000; start += limit) {
      const body = await cmcGet(
        CMC_ENDPOINTS.issuer,
        { issuer_id: String(issuerId), start: String(start), limit: String(limit) },
        options,
      );
      const data = isRecord(body.data) ? body.data : {};
      const pageRecord =
        (Array.isArray(data.issuers) ? data.issuers.filter(isRecord)[0] : undefined) ??
        (isRecord(data.issuer) ? data.issuer : undefined) ??
        data;
      if (start === 1) record = pageRecord;

      if (!Array.isArray(pageRecord.tokens)) {
        throw new Error(`CoinMarketCap issuer ${String(issuerId)} returned no usable token inventory`);
      }
      const tokens = pageRecord.tokens.filter(isRecord);
      for (const token of tokens) {
        const cryptoId = asNumber(token.crypto_id);
        if (cryptoId !== null) tokenCryptoIds.add(cryptoId);
      }

      hasMore = pageRecord.has_more === true || data.has_more === true;
      if (!hasMore) break;
      if (tokens.length === 0) {
        throw new Error(`CoinMarketCap issuer ${String(issuerId)} reports more token pages but returned an empty page`);
      }
    }

    if (hasMore) {
      throw new Error(`CoinMarketCap issuer ${String(issuerId)} exceeded the issuer token pagination safety cap`);
    }

    roster.push({
      issuerId,
      name: asString(record.name) ?? "Unknown issuer",
      tokenCryptoIds: [...tokenCryptoIds],
      raw: record,
    });
  }
  return roster;
}

export async function fetchKeyInfo(options: CmcAdapterOptions = {}): Promise<unknown> {
  const body = await cmcGet(CMC_ENDPOINTS.keyInfo, {}, options);
  return body.data;
}
