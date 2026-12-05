import type {
  DrillCounts,
  DrillResult,
  ExposureEvidence,
  ExposureResult,
  Outage,
  RwaAsset,
  Verdict,
  WatchlistItem,
  Wrapper,
} from "../types";
import { EVIDENCE_ENDPOINT } from "./adapter";

export interface RuleOptions {
  fetchedAt?: string;
  endpoint?: string;
  allowedChains?: string[];
  active?: boolean;
}

type CandidateAssessment =
  | { outcome: "pass" }
  | { outcome: "fail"; reason: string }
  | { outcome: "missing"; reason: string };

function normalizeChain(chain: string | null | undefined): string | null {
  return chain && chain.trim() !== "" ? chain.trim().toLowerCase() : null;
}

function canonicalIssuerId(id: number | string): string {
  return String(id).trim().toLowerCase();
}

function sameOutageId(id: number | string | null, outageId: string): boolean {
  return id !== null && canonicalIssuerId(id) === canonicalIssuerId(outageId);
}

function sameIssuer(left: number | string | null, right: number | string | null): boolean {
  return left !== null && right !== null && canonicalIssuerId(left) === canonicalIssuerId(right);
}

function wrapperOnOutageChain(wrapper: Wrapper, outage: Outage): boolean {
  return outage.kind === "chain" && normalizeChain(wrapper.chain) === normalizeChain(outage.id);
}

function wrapperFromOutageIssuer(wrapper: Wrapper, outage: Outage): boolean {
  return outage.kind === "issuer" && sameOutageId(wrapper.issuerId, outage.id);
}

function emptyCounts(): DrillCounts {
  return { unaffected: 0, alternative: 0, none: 0, unknown: 0 };
}

function addCount(counts: DrillCounts, verdict: Verdict): void {
  counts[verdict] += 1;
}

function makeEvidence(
  item: WatchlistItem,
  subject: Wrapper | null,
  fetchedAt: string,
  endpoint: string,
): ExposureEvidence {
  return {
    underlyingId: item.rwaId,
    wrapperCryptoId: subject?.cryptoId ?? item.chosenCryptoId,
    issuerId: subject?.issuerId ?? null,
    contractAddress: subject?.contractAddress ?? null,
    chain: subject?.chain ?? null,
    price: subject?.price ?? null,
    volume24h: subject?.volume24h ?? null,
    fetchedAt,
    endpoint,
  };
}

function findAsset(assets: RwaAsset[], rwaId: number): RwaAsset | undefined {
  return assets.find((asset) => asset.rwaId === rwaId);
}

function findChosen(asset: RwaAsset | undefined, item: WatchlistItem): Wrapper | undefined {
  return asset?.wrappers.find((wrapper) => wrapper.cryptoId === item.chosenCryptoId);
}

function chainEvidenceConflicts(item: WatchlistItem, chosen: Wrapper): boolean {
  const expected = normalizeChain(item.chain);
  const documented = normalizeChain(chosen.chain);
  return expected !== null && documented !== null && expected !== documented;
}

function baselineVerdict(item: WatchlistItem, asset: RwaAsset | undefined, chosen: Wrapper | undefined): Verdict {
  if (!asset || asset.assetType !== "stock" || !chosen) return "unknown";
  if (chainEvidenceConflicts(item, chosen)) return "unknown";
  return "unaffected";
}

function assessCandidate(
  candidate: Wrapper,
  chosen: Wrapper,
  outage: Outage,
  allowedChains: Set<string> | null,
): CandidateAssessment {
  if (candidate.cryptoId === chosen.cryptoId) {
    return { outcome: "fail", reason: "candidate is the affected wrapper itself" };
  }
  if (sameIssuer(candidate.issuerId, chosen.issuerId)) {
    return { outcome: "fail", reason: "candidate has the same issuer as the affected wrapper" };
  }
  if (outage.kind === "issuer" && sameOutageId(candidate.issuerId, outage.id)) {
    return { outcome: "fail", reason: "candidate belongs to the issuer removed by the outage" };
  }

  const chain = normalizeChain(candidate.chain);
  const missing: string[] = [];
  const failures: string[] = [];

  if (candidate.issuerId === null || chosen.issuerId === null) {
    missing.push("candidate or chosen wrapper is missing issuer identity evidence");
  }

  if (!chain) missing.push("candidate is missing documented platform network metadata");
  if (!candidate.contractAddress) missing.push("candidate is missing a documented contract address");
  if (chain && outage.kind === "chain" && chain === normalizeChain(outage.id)) {
    failures.push("candidate is on the chain removed by the outage");
  }
  if (chain && allowedChains !== null && !allowedChains.has(chain)) {
    failures.push(`candidate chain ${chain} is not in the configured allowed chain set`);
  }
  if (candidate.price === null) missing.push("candidate is missing token-level price evidence");
  if (candidate.volume24h === null) missing.push("candidate is missing token-level 24h volume evidence");
  if (candidate.price !== null && (!Number.isFinite(candidate.price) || candidate.price <= 0)) {
    failures.push("candidate reports a non-positive token-level price");
  }
  if (candidate.volume24h !== null && (!Number.isFinite(candidate.volume24h) || candidate.volume24h <= 0)) {
    failures.push("candidate reports zero token-level 24h volume");
  }

  if (failures.length > 0) return { outcome: "fail", reason: failures.join("; ") };
  if (missing.length > 0) return { outcome: "missing", reason: missing.join("; ") };
  return { outcome: "pass" };
}

function chooseAlternative(candidates: Wrapper[]): Wrapper {
  return [...candidates].sort((left, right) => {
    const volumeDifference = (right.volume24h ?? 0) - (left.volume24h ?? 0);
    if (volumeDifference !== 0) return volumeDifference;
    return (right.price ?? 0) - (left.price ?? 0);
  })[0];
}

function classifyExposure(
  item: WatchlistItem,
  assets: RwaAsset[],
  outage: Outage,
  outageActive: boolean,
  allowedChains: Set<string> | null,
  fetchedAt: string,
  endpoint: string,
): ExposureResult {
  const asset = findAsset(assets, item.rwaId);
  const chosen = findChosen(asset, item);

  if (!asset || asset.assetType !== "stock") {
    return {
      item,
      verdict: "unknown",
      alternative: null,
      reason: "underlying asset evidence is absent or is not a CMC stock RWA; identity was not inferred from a ticker",
      evidence: makeEvidence(item, null, fetchedAt, endpoint),
    };
  }

  if (!chosen) {
    return {
      item,
      verdict: "unknown",
      alternative: null,
      reason: "chosen wrapper ID was not returned for this CMC underlying ID",
      evidence: makeEvidence(item, null, fetchedAt, endpoint),
    };
  }

  if (chainEvidenceConflicts(item, chosen)) {
    return {
      item,
      verdict: "unknown",
      alternative: null,
      reason: "watchlist chain conflicts with the documented contract platform network",
      evidence: makeEvidence(item, chosen, fetchedAt, endpoint),
    };
  }

  if (!outageActive) {
    return {
      item,
      verdict: "unaffected",
      alternative: null,
      reason: "outage switch is off, so no issuer or chain removal is applied",
      evidence: makeEvidence(item, chosen, fetchedAt, endpoint),
    };
  }

  if (outage.kind === "issuer" && chosen.issuerId === null) {
    return {
      item,
      verdict: "unknown",
      alternative: null,
      reason: "chosen wrapper is missing issuer identity evidence, so the issuer outage cannot be ruled out",
      evidence: makeEvidence(item, chosen, fetchedAt, endpoint),
    };
  }

  const affected = wrapperFromOutageIssuer(chosen, outage) || wrapperOnOutageChain(chosen, outage);
  if (!affected) {
    if (outage.kind === "chain" && !chosen.chain) {
      return {
        item,
        verdict: "unknown",
        alternative: null,
        reason: "chosen wrapper is missing documented network metadata, so the chain outage cannot be ruled out",
        evidence: makeEvidence(item, chosen, fetchedAt, endpoint),
      };
    }
    return {
      item,
      verdict: "unaffected",
      alternative: null,
      reason: "chosen wrapper is outside the removed issuer and outside the removed chain",
      evidence: makeEvidence(item, chosen, fetchedAt, endpoint),
    };
  }

  const passing: Wrapper[] = [];
  const missingReasons: string[] = [];
  const failureReasons: string[] = [];

  for (const candidate of asset.wrappers) {
    if (candidate.cryptoId === chosen.cryptoId) continue;
    const assessment = assessCandidate(candidate, chosen, outage, allowedChains);
    if (assessment.outcome === "pass") passing.push(candidate);
    if (assessment.outcome === "missing") missingReasons.push(assessment.reason);
    if (assessment.outcome === "fail") failureReasons.push(assessment.reason);
  }

  if (passing.length > 0) {
    const alternative = chooseAlternative(passing);
    return {
      item,
      verdict: "alternative",
      alternative,
      reason: "a different-issuer wrapper shares the CMC underlying ID, has documented contract/network evidence on an unaffected allowed chain, and reports positive price and 24h volume",
      evidence: makeEvidence(item, alternative, fetchedAt, endpoint),
    };
  }

  if (missingReasons.length > 0) {
    return {
      item,
      verdict: "unknown",
      alternative: null,
      reason: `required evidence is missing and could change the verdict: ${[...new Set(missingReasons)].join("; ")}`,
      evidence: makeEvidence(item, chosen, fetchedAt, endpoint),
    };
  }

  return {
    item,
    verdict: "none",
    alternative: null,
    reason:
      failureReasons.length > 0
        ? `no returned candidate passed the rule: ${[...new Set(failureReasons)].join("; ")}`
        : "no alternative wrapper was returned for this CMC underlying ID",
    evidence: makeEvidence(item, chosen, fetchedAt, endpoint),
  };
}

export function runDrill(
  watchlist: WatchlistItem[],
  assets: RwaAsset[],
  outage: Outage,
  options: RuleOptions = {},
): DrillResult {
  const fetchedAt = options.fetchedAt ?? new Date().toISOString();
  const endpoint = options.endpoint ?? EVIDENCE_ENDPOINT;
  const allowedChains = options.allowedChains
    ? new Set(
        options.allowedChains
          .map((chain) => normalizeChain(chain))
          .filter((chain): chain is string => chain !== null),
      )
    : null;

  const before = emptyCounts();
  for (const item of watchlist) {
    const asset = findAsset(assets, item.rwaId);
    addCount(before, baselineVerdict(item, asset, findChosen(asset, item)));
  }

  const exposures = watchlist.map((item) =>
    classifyExposure(item, assets, outage, options.active !== false, allowedChains, fetchedAt, endpoint),
  );
  const after = emptyCounts();
  for (const exposure of exposures) addCount(after, exposure.verdict);

  return {
    before,
    after,
    exposures,
    outage,
    fetchedAt,
    endpoints: [
      "GET /v5/real-world-assets/quotes/latest?rwa_id=...&convert=USD",
      "GET /v2/cryptocurrency/info?id=...&aux=platform&skip_invalid=true",
    ],
  };
}
