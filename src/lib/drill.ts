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
} from "./types";

export const CMC_ENDPOINTS = [
  "/v1/cryptocurrency/map",
  "/v2/cryptocurrency/info",
  "/v3/cryptocurrency/quotes/latest",
] as const;

const verdictOrder: Record<Verdict, number> = {
  none: 0,
  unknown: 1,
  alternative: 2,
  unaffected: 3,
};

function emptyCounts(): DrillCounts {
  return { unaffected: 0, alternative: 0, none: 0, unknown: 0 };
}

function addCount(counts: DrillCounts, verdict: Verdict) {
  counts[verdict] += 1;
}

function normalize(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase();
}

function outageMatches(wrapper: Wrapper, outage: Outage): boolean {
  if (outage.kind === "issuer") {
    return String(wrapper.issuerId) === outage.id || normalize(wrapper.issuerName) === normalize(outage.id);
  }
  return normalize(wrapper.chain) === normalize(outage.id);
}

function hasKnownChain(wrapper: Wrapper): boolean {
  return normalize(wrapper.chain).length > 0;
}

function hasMarketSignal(wrapper: Wrapper): boolean {
  return (
    wrapper.price !== null && wrapper.volume24h !== null && hasKnownChain(wrapper) && wrapper.contractAddress !== null
  );
}

function evidenceFor(item: WatchlistItem, wrapper: Wrapper | undefined, fetchedAt: string): ExposureEvidence {
  return {
    underlyingId: item.rwaId,
    wrapperCryptoId: item.chosenCryptoId,
    issuerId: wrapper?.issuerId ?? 0,
    contractAddress: wrapper?.contractAddress ?? null,
    chain: wrapper?.chain ?? item.chain ?? null,
    price: wrapper?.price ?? null,
    volume24h: wrapper?.volume24h ?? null,
    fetchedAt,
    endpoint: CMC_ENDPOINTS[2],
  };
}

function uniqueItems(items: WatchlistItem[]): WatchlistItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.rwaId}:${item.chosenCryptoId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function evaluateExposure(
  asset: RwaAsset | undefined,
  item: WatchlistItem,
  outage: Outage,
  outageActive: boolean,
  allowedChains: string[],
  fetchedAt: string,
): ExposureResult {
  const wrapper = asset?.wrappers.find((candidate) => candidate.cryptoId === item.chosenCryptoId);
  const evidence = evidenceFor(item, wrapper, fetchedAt);

  if (!asset || !wrapper) {
    return {
      item,
      verdict: "unknown",
      alternative: null,
      reason: "The selected wrapper is not present in the ID-mapped dataset; identity was not inferred from the ticker.",
      evidence,
    };
  }

  if (!hasMarketSignal(wrapper)) {
    return {
      item,
      verdict: "unknown",
      alternative: null,
      reason: "The selected wrapper has incomplete market or network data, so the drill cannot verify its status.",
      evidence,
    };
  }

  const impacted = outageActive && outageMatches(wrapper, outage);
  if (!impacted) {
    return {
      item,
      verdict: "unaffected",
      alternative: null,
      reason: "The selected wrapper remains outside the outage scope.",
      evidence,
    };
  }

  const candidates = asset.wrappers.filter(
    (candidate) => candidate.cryptoId !== wrapper.cryptoId && !outageMatches(candidate, outage),
  );
  const allowed = new Set(allowedChains.map(normalize));
  const chainEligibleOrUnknown = candidates.filter(
    (candidate) => !hasKnownChain(candidate) || allowed.has(normalize(candidate.chain)),
  );
  const verified = chainEligibleOrUnknown
    .filter(hasMarketSignal)
    .sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0));

  if (verified.length > 0) {
    return {
      item,
      verdict: "alternative",
      alternative: verified[0],
      reason: `${verified[0].issuerName} on ${verified[0].chain} is an ID-mapped alternative outside the outage scope.`,
      evidence,
    };
  }

  if (chainEligibleOrUnknown.length > 0) {
    return {
      item,
      verdict: "unknown",
      alternative: null,
      reason: "Potential alternatives exist, but their market or network evidence is incomplete.",
      evidence,
    };
  }

  return {
    item,
    verdict: "none",
    alternative: null,
    reason: candidates.length
      ? "No surviving alternative is permitted by the selected chain profile."
      : "No other ID-mapped wrapper exists for this underlying exposure.",
    evidence,
  };
}

export function countExposures(exposures: ExposureResult[]): DrillCounts {
  const counts = emptyCounts();
  exposures.forEach((exposure) => addCount(counts, exposure.verdict));
  return counts;
}

export function runDrill(
  assets: RwaAsset[],
  watchlist: WatchlistItem[],
  outage: Outage,
  outageActive: boolean,
  allowedChains: string[],
  fetchedAt = new Date().toISOString(),
): DrillResult {
  const items = uniqueItems(watchlist);
  const assetById = new Map(assets.map((asset) => [asset.rwaId, asset]));

  const beforeExposures = items.map((item) =>
    evaluateExposure(assetById.get(item.rwaId), item, outage, false, allowedChains, fetchedAt),
  );
  const afterExposures = items
    .map((item) => evaluateExposure(assetById.get(item.rwaId), item, outage, outageActive, allowedChains, fetchedAt))
    .sort((a, b) => verdictOrder[a.verdict] - verdictOrder[b.verdict]);

  return {
    before: countExposures(beforeExposures),
    after: countExposures(afterExposures),
    exposures: afterExposures,
    outage,
    fetchedAt,
    endpoints: [...CMC_ENDPOINTS],
  };
}
