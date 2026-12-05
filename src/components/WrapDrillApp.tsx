"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CmcRefusal, DrillResult, ExposureResult, OutageKind, RwaAsset, Verdict, WatchlistItem, Wrapper } from "@/lib/types";
import { EvidenceDrawer } from "./EvidenceDrawer";
import { CountCards, OutcomeBadge } from "./OutcomeSummary";

type DrillResponse = DrillResult & {
  dataMode: "live";
  refusals: CmcRefusal[];
  endpointFields: Record<string, string[]>;
};

type AssetsResponse = {
  assets: RwaAsset[];
  fetchedAt: string;
  dataMode: "live";
  refusals: CmcRefusal[];
  endpointFields: Record<string, string[]>;
};

type ChainProfile = "broad" | "ethereum";
type SectionId = "drill-console" | "differentiation" | "use-cases" | "architecture";

const SECTION_IDS: SectionId[] = ["drill-console", "differentiation", "use-cases", "architecture"];

const profiles: Record<ChainProfile, { label: string; chains: string[]; shortChains: string[]; description: string }> = {
  broad: {
    label: "Broad chains",
    chains: ["ethereum", "solana", "arbitrum", "base", "polygon", "bnb", "hyperliquid"],
    shortChains: ["ETH", "SOL", "ARB", "BASE", "POL", "BNB", "HYPE"],
    description: "Allows major networks currently used by tracked tokenized-stock wrappers.",
  },
  ethereum: {
    label: "Ethereum only",
    chains: ["ethereum"],
    shortChains: ["ETH"],
    description: "Restricts fallback routing exclusively to Ethereum mainnet.",
  },
};

const exposureVerdictOrder: Record<Verdict, number> = {
  none: 0,
  unknown: 1,
  alternative: 2,
  unaffected: 3,
};

const storageKey = "wrapdrill.settings.v2";

interface StoredSettings {
  watchlist: unknown;
  issuerOutage: unknown;
  chainOutage: unknown;
  outageKind: unknown;
  outageActive: unknown;
  profile: unknown;
}

const CHAIN_LABELS: Record<string, string> = {
  ethereum: "Ethereum",
  solana: "Solana",
  arbitrum: "Arbitrum",
  base: "Base",
  bnb: "BNB Chain",
  polygon: "Polygon",
  hyperliquid: "Hyperliquid",
  okb: "OKB",
  "robinhood-placeholder": "Robinhood (placeholder)",
};

function formatChain(chain: string | null) {
  return chain ?? "unknown network";
}

function formatChainLabel(chain: string | null): string {
  if (!chain) return "Unknown network";
  return CHAIN_LABELS[chain.toLowerCase()] ?? chain;
}

function formatUsdPrice(price: number | null): string {
  if (price === null || !Number.isFinite(price)) return "—";
  return `$${price.toFixed(2)}`;
}

function formatCompactUsd(volume: number | null): string {
  if (volume === null || !Number.isFinite(volume)) return "—";
  if (volume >= 1_000_000_000) return `$${(volume / 1_000_000_000).toFixed(2)}B`;
  if (volume >= 1_000_000) return `$${(volume / 1_000_000).toFixed(2)}M`;
  if (volume >= 1_000) return `$${(volume / 1_000).toFixed(1)}K`;
  return `$${Math.round(volume).toLocaleString()}`;
}

function formatTimeShort(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function capitalizeText(text: string): string {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function readStoredSettings(): StoredSettings | null {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (!stored) return null;
    const parsed: unknown = JSON.parse(stored);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as StoredSettings) : null;
  } catch {
    return null;
  }
}

function writeStoredSettings(settings: {
  watchlist: WatchlistItem[];
  issuerOutage: string;
  chainOutage: string;
  outageKind: OutageKind;
  outageActive: boolean;
  profile: ChainProfile;
}) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    // Settings persistence is optional; blocked browser storage must not stop the drill.
  }
}

function wrapperEvidenceScore(wrapper: Wrapper): number {
  let score = 0;
  if (wrapper.issuerId !== null) score += 1;
  if (wrapper.contractAddress) score += 4;
  if (wrapper.chain) score += 2;
  if (wrapper.price !== null && wrapper.price > 0) score += 4;
  if (wrapper.volume24h !== null && wrapper.volume24h > 0) score += 8;
  return score;
}

function hasCompleteWrapperEvidence(wrapper: Wrapper): boolean {
  return (
    wrapper.issuerId !== null &&
    wrapper.contractAddress !== null &&
    wrapper.chain !== null &&
    wrapper.price !== null &&
    wrapper.price > 0 &&
    wrapper.volume24h !== null &&
    wrapper.volume24h > 0
  );
}

function defaultWrapper(asset: RwaAsset): Wrapper | undefined {
  return [...asset.wrappers].sort((left, right) => {
    const completenessDifference = Number(hasCompleteWrapperEvidence(right)) - Number(hasCompleteWrapperEvidence(left));
    if (completenessDifference !== 0) return completenessDifference;
    const scoreDifference = wrapperEvidenceScore(right) - wrapperEvidenceScore(left);
    if (scoreDifference !== 0) return scoreDifference;
    return (right.volume24h ?? 0) - (left.volume24h ?? 0);
  })[0];
}

function defaultWatchlist(assets: RwaAsset[]): WatchlistItem[] {
  return assets.slice(0, 5).flatMap((asset) => {
    const wrapper = defaultWrapper(asset);
    return wrapper ? [{ rwaId: asset.rwaId, chosenCryptoId: wrapper.cryptoId, chain: wrapper.chain ?? "unknown", held: true }] : [];
  });
}

function issuerOptionsFor(assets: RwaAsset[]) {
  const issuers = new Map<string, string>();
  assets.flatMap((asset) => asset.wrappers).forEach((wrapper) => {
    if (wrapper.issuerId !== null) issuers.set(String(wrapper.issuerId), wrapper.issuerName);
  });
  return [...issuers.entries()].map(([id, name]) => ({ id, name }));
}

function chainOptionsFor(assets: RwaAsset[]) {
  return [...new Set(assets.flatMap((asset) => asset.wrappers.map((wrapper) => wrapper.chain)).filter((chain): chain is string => Boolean(chain)))];
}

function validatedStoredWatchlist(value: unknown, assets: RwaAsset[]): WatchlistItem[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 5) return null;
  const seen = new Set<number>();
  const watchlist: WatchlistItem[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const candidate = entry as Record<string, unknown>;
    if (
      !Number.isInteger(candidate.rwaId) ||
      !Number.isInteger(candidate.chosenCryptoId) ||
      typeof candidate.chain !== "string" ||
      candidate.chain.trim().length === 0 ||
      candidate.chain.trim().length > 64 ||
      typeof candidate.held !== "boolean"
    ) {
      continue;
    }

    const rwaId = candidate.rwaId as number;
    const chosenCryptoId = candidate.chosenCryptoId as number;
    const asset = assets.find((item) => item.rwaId === rwaId);
    if (!asset || seen.has(rwaId)) continue;
    if (!asset.wrappers.some((wrapper) => wrapper.cryptoId === chosenCryptoId)) {
      const replacement = defaultWrapper(asset);
      if (!replacement) continue;
      seen.add(rwaId);
      watchlist.push({ rwaId, chosenCryptoId: replacement.cryptoId, chain: replacement.chain ?? "unknown", held: false });
      continue;
    }
    seen.add(rwaId);
    watchlist.push({ rwaId, chosenCryptoId, chain: candidate.chain.trim(), held: candidate.held });
  }

  if (watchlist.length === 0) return null;
  for (const asset of assets) {
    if (watchlist.length >= 3) break;
    if (seen.has(asset.rwaId)) continue;
    const wrapper = defaultWrapper(asset);
    if (!wrapper) continue;
    seen.add(asset.rwaId);
    watchlist.push({ rwaId: asset.rwaId, chosenCryptoId: wrapper.cryptoId, chain: wrapper.chain ?? "unknown", held: false });
  }

  return watchlist.length >= 3 ? watchlist : null;
}

async function responseError(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "error" in body && typeof body.error === "string") return body.error;
  } catch {
    // Use the fallback below when the error response is not JSON.
  }
  return fallback;
}

export default function WrapDrillApp() {
  const [assets, setAssets] = useState<RwaAsset[]>([]);
  const [assetsFetchedAt, setAssetsFetchedAt] = useState<string | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [outageKind, setOutageKind] = useState<OutageKind>("issuer");
  const [issuerOutage, setIssuerOutage] = useState("");
  const [chainOutage, setChainOutage] = useState("");
  const [outageActive, setOutageActive] = useState(true);
  const [profile, setProfile] = useState<ChainProfile>("broad");
  const [result, setResult] = useState<DrillResponse | null>(null);
  const [selectedExposure, setSelectedExposure] = useState<ExposureResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assetsError, setAssetsError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [activeSection, setActiveSection] = useState<SectionId>("drill-console");
  const closeDrawer = useCallback(() => setSelectedExposure(null), []);

  const issuerOptions = useMemo(() => issuerOptionsFor(assets), [assets]);
  const chainOptions = useMemo(() => chainOptionsFor(assets), [assets]);
  const orderedExposures = useMemo(
    () => [...(result?.exposures ?? [])].sort((left, right) => exposureVerdictOrder[left.verdict] - exposureVerdictOrder[right.verdict]),
    [result],
  );

  const totalWrappers = useMemo(() => assets.reduce((sum, asset) => sum + asset.wrappers.length, 0), [assets]);

  const backedIssuerId = useMemo(
    () => issuerOptions.find((issuer) => issuer.name.toLowerCase().includes("backed"))?.id ?? issuerOptions[0]?.id ?? "",
    [issuerOptions],
  );

  const solanaChainId = useMemo(
    () => chainOptions.find((chain) => chain.toLowerCase() === "solana") ?? chainOptions[0] ?? "",
    [chainOptions],
  );

  useEffect(() => {
    const controller = new AbortController();

    async function loadAssets() {
      setAssetsLoading(true);
      setAssetsError(null);
      try {
        const response = await fetch("/api/assets", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error(await responseError(response, "Live CoinMarketCap assets could not be loaded."));
        const payload = (await response.json()) as AssetsResponse;
        if (controller.signal.aborted) return;

        const stored = readStoredSettings();
        const storedWatchlist = stored ? validatedStoredWatchlist(stored.watchlist, payload.assets) : null;
        const issuers = issuerOptionsFor(payload.assets);
        const chains = chainOptionsFor(payload.assets);

        setAssets(payload.assets);
        setAssetsFetchedAt(payload.fetchedAt);
        setWatchlist(storedWatchlist ?? defaultWatchlist(payload.assets));
        setIssuerOutage(
          typeof stored?.issuerOutage === "string" && issuers.some((issuer) => issuer.id === stored.issuerOutage)
            ? stored.issuerOutage
            : (issuers[0]?.id ?? ""),
        );
        setChainOutage(
          typeof stored?.chainOutage === "string" && chains.includes(stored.chainOutage)
            ? stored.chainOutage
            : (chains[0] ?? ""),
        );
        if (stored?.outageKind === "issuer" || stored?.outageKind === "chain") setOutageKind(stored.outageKind);
        if (typeof stored?.outageActive === "boolean") setOutageActive(stored.outageActive);
        if (stored?.profile === "broad" || stored?.profile === "ethereum") setProfile(stored.profile);
        setHydrated(true);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setAssetsError(loadError instanceof Error ? loadError.message : "Live CoinMarketCap assets could not be loaded.");
        }
      } finally {
        if (!controller.signal.aborted) setAssetsLoading(false);
      }
    }

    void loadAssets();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    setSelectedExposure(null);

    const outageId = outageKind === "issuer" ? issuerOutage : chainOutage;
    if (watchlist.length < 3 || !outageId) {
      setResult(null);
      setLoading(false);
      return;
    }

    const outage = { kind: outageKind, id: outageId };
    writeStoredSettings({ watchlist, issuerOutage, chainOutage, outageKind, outageActive, profile });

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/drill", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ watchlist, outage, active: outageActive, allowedChains: profiles[profile].chains }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(await responseError(response, "Drill request failed."));
        setResult((await response.json()) as DrillResponse);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Drill request failed.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 120);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [watchlist, outageKind, issuerOutage, chainOutage, outageActive, profile, hydrated]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveSection(visible[0].target.id as SectionId);
        }
      },
      { rootMargin: "-20% 0px -60% 0px", threshold: 0 },
    );
    for (const id of SECTION_IDS) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [hydrated]);

  const selectedIds = new Set(watchlist.map((item) => item.rwaId));

  function updateWrapper(rwaId: number, cryptoId: number) {
    const asset = assets.find((candidate) => candidate.rwaId === rwaId);
    const wrapper = asset?.wrappers.find((candidate) => candidate.cryptoId === cryptoId);
    if (!wrapper) return;
    setWatchlist((current) =>
      current.map((item) =>
        item.rwaId === rwaId ? { ...item, chosenCryptoId: cryptoId, chain: wrapper.chain ?? "unknown" } : item,
      ),
    );
  }

  function updateHeld(rwaId: number, held: boolean) {
    setWatchlist((current) => current.map((item) => (item.rwaId === rwaId ? { ...item, held } : item)));
  }

  function toggleAsset(rwaId: number, enabled: boolean) {
    setWatchlist((current) => {
      if (enabled) {
        if (current.length >= 5 || current.some((item) => item.rwaId === rwaId)) return current;
        const asset = assets.find((candidate) => candidate.rwaId === rwaId);
        const wrapper = asset ? defaultWrapper(asset) : undefined;
        if (!wrapper) return current;
        return [...current, { rwaId, chosenCryptoId: wrapper.cryptoId, chain: wrapper.chain ?? "unknown", held: false }];
      }
      if (current.length <= 3) return current;
      return current.filter((item) => item.rwaId !== rwaId);
    });
  }

  function applyPreset(preset: "backed-issuer" | "solana-halt" | "eth-stress") {
    setOutageActive(true);
    if (preset === "backed-issuer") {
      setOutageKind("issuer");
      if (backedIssuerId) setIssuerOutage(backedIssuerId);
      setProfile("broad");
    } else if (preset === "solana-halt") {
      setOutageKind("chain");
      if (solanaChainId) setChainOutage(solanaChainId);
      setProfile("broad");
    } else {
      setOutageKind("chain");
      if (solanaChainId) setChainOutage(solanaChainId);
      setProfile("ethereum");
    }
  }

  const activePreset = useMemo(() => {
    if (!outageActive) return null;
    if (outageKind === "issuer" && issuerOutage === backedIssuerId && profile === "broad") return "backed-issuer";
    if (outageKind === "chain" && chainOutage === solanaChainId && profile === "broad") return "solana-halt";
    if (outageKind === "chain" && chainOutage === solanaChainId && profile === "ethereum") return "eth-stress";
    return null;
  }, [outageActive, outageKind, issuerOutage, backedIssuerId, chainOutage, solanaChainId, profile]);

  const selectedIssuerName = issuerOptions.find((issuer) => issuer.id === issuerOutage)?.name ?? issuerOutage;
  const outageLabel = outageKind === "issuer" ? selectedIssuerName : formatChainLabel(chainOutage);
  const liveStatus = assetsError ? "Live data unavailable" : assetsLoading ? "Loading live CMC data" : "Live CMC data";
  const fetchedTimeLabel = formatTimeShort(result?.fetchedAt ?? assetsFetchedAt);

  const totalDrillExposures = result ? result.exposures.length : 0;
  const resilienceSummary = useMemo(() => {
    if (!result || totalDrillExposures === 0) return "";
    const { none, unknown, alternative, unaffected } = result.after;
    const coveredPct = Math.round(((unaffected + alternative) / totalDrillExposures) * 100);
    if (none > 0 || unknown > 0) {
      const gapCount = none + unknown;
      return `${coveredPct}% continuity · ${gapCount} exposure ${gapCount === 1 ? "gap requires" : "gaps require"} review`;
    }
    return `100% covered · ${unaffected} unaffected, ${alternative} reroutable`;
  }, [result, totalDrillExposures]);

  return (
    <div className="page-frame">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-group">
            <svg className="brand-mark" width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect x="1" y="1" width="30" height="30" rx="7" fill="#0b0f17" stroke="#1e293b" strokeWidth="1.5" />
              <path
                d="M16 5.5L24.5 9.2V15.4C24.5 20.6 20.9 25.1 16 26.8C11.1 25.1 7.5 20.6 7.5 15.4V9.2L16 5.5Z"
                stroke="#38bdf8"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <circle cx="12.8" cy="15.2" r="2.2" fill="#f8fafc" />
              <circle cx="19.2" cy="15.2" r="2.2" fill="#38bdf8" />
              <path d="M14.7 15.2H17.3" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <h1 className="brand-title">WrapDrill</h1>
            <span className="brand-divider" aria-hidden="true" />
            <span className="brand-org">SIERA Labs</span>
            <span className="brand-product">RWA Continuity Console</span>
          </div>

          <nav className="topbar-nav" aria-label="Primary sections">
            <a href="#drill-console" onClick={() => setActiveSection("drill-console")}>Live Drill</a>
            <a href="#differentiation" onClick={() => setActiveSection("differentiation")}>Why WrapDrill</a>
            <a href="#use-cases" onClick={() => setActiveSection("use-cases")}>Who It Helps</a>
            <a href="#architecture" onClick={() => setActiveSection("architecture")}>CMC Proof</a>
          </nav>

          <div className="topbar-status">
            <span className={assets.length > 0 && !assetsError ? "live-pill" : "status-pill"}>
              <span className="live-dot" aria-hidden="true" />
              {liveStatus}
            </span>
            {fetchedTimeLabel && <span className="sync-time tabular">Synced {fetchedTimeLabel}</span>}
            <a className="cmc-chip" href="https://coinmarketcap.com" target="_blank" rel="noreferrer">
              CoinMarketCap
              <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M6 3.5H12.5V10M12.2 3.8L4.5 11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          </div>
        </div>
      </header>

      <main className="app-shell">
        <section className="hero-band">
          <div className="hero-copy-block">
            <p className="eyebrow">CoinMarketCap RWA Track · Fail-Closed Continuity Engine</p>
            <h2 className="hero-headline">
              If one issuer or chain goes down, prove which tokenized equities survive.
            </h2>
            <p className="hero-copy">
              Price trackers only quote tickers. WrapDrill stress-tests single-issuer and single-chain outages against live CoinMarketCap RWA IDs — surfacing verified cross-issuer fallbacks, unmitigated holes, and audit evidence in one switch.
            </p>
          </div>

          <div className="telemetry-strip" aria-label="Live CoinMarketCap coverage">
            <div className="telemetry-cell">
              <span>Tracked RWAs</span>
              <strong className="tabular">{assets.length > 0 ? assets.length : "—"} Equities</strong>
            </div>
            <div className="telemetry-cell">
              <span>Live Wrappers</span>
              <strong className="tabular">{totalWrappers > 0 ? totalWrappers : "—"} Routes</strong>
            </div>
            <div className="telemetry-cell">
              <span>Graph Scope</span>
              <strong className="tabular">
                {issuerOptions.length > 0 ? `${issuerOptions.length} Issuers · ${chainOptions.length} Chains` : "Loading…"}
              </strong>
            </div>
          </div>
        </section>

        <section className="preset-bar" aria-label="Outage presets and verification policy">
          <div className="preset-actions">
            <span className="preset-label">Scenarios</span>
            <button
              type="button"
              className={activePreset === "backed-issuer" ? "preset-btn active" : "preset-btn"}
              onClick={() => applyPreset("backed-issuer")}
              disabled={assets.length === 0}
            >
              Backed Issuer Outage
            </button>
            <button
              type="button"
              className={activePreset === "solana-halt" ? "preset-btn active" : "preset-btn"}
              onClick={() => applyPreset("solana-halt")}
              disabled={assets.length === 0}
            >
              Solana Chain Halt
            </button>
            <button
              type="button"
              className={activePreset === "eth-stress" ? "preset-btn active" : "preset-btn"}
              onClick={() => applyPreset("eth-stress")}
              disabled={assets.length === 0}
            >
              Ethereum-Only Stress
            </button>
          </div>

          <div className="trust-note">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M8 1.8L13.2 4V7.6C13.2 10.9 10.9 13.7 8 14.7C5.1 13.7 2.8 10.9 2.8 7.6V4L8 1.8Z"
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <path d="M5.7 8.1L7.3 9.7L10.5 6.3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>ID-matched only · Never inferred from tickers · Zero wallet or custody</span>
          </div>
        </section>

        <div id="drill-console" className="workspace-grid">
          <section className="panel setup-panel" aria-labelledby="setup-heading">
            <div className="panel-header">
              <div className="panel-title-group">
                <div className="step-title-row">
                  <span className="step-badge">01</span>
                  <h2 id="setup-heading">Exposure watchlist</h2>
                </div>
                <p className="subtle">3–5 equities · no login · no wallet · no balances</p>
              </div>
              <div className="panel-header-actions">
                <span className="count-pill tabular">{watchlist.length} / 5</span>
                {assets.length > 0 && (
                  <button
                    type="button"
                    className="reset-btn"
                    onClick={() => setWatchlist(defaultWatchlist(assets))}
                    title="Restore default liquid wrappers"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {assetsLoading && <p className="subtle">Loading live CoinMarketCap stock RWAs…</p>}
            {assetsError && <p className="error-box">{assetsError}</p>}

            <div className="asset-list">
              {assets.map((asset) => {
                const item = watchlist.find((candidate) => candidate.rwaId === asset.rwaId);
                const selected = selectedIds.has(asset.rwaId);
                const chosenWrapper = item ? asset.wrappers.find((wrapper) => wrapper.cryptoId === item.chosenCryptoId) : undefined;
                return (
                  <article className={selected ? "asset-card selected" : "asset-card"} key={asset.rwaId}>
                    <div className="asset-card-head">
                      <div className="asset-line-top">
                        <label className="asset-toggle">
                          <input
                            id={`asset-${asset.rwaId}`}
                            name={`asset-${asset.rwaId}`}
                            type="checkbox"
                            checked={selected}
                            disabled={(!selected && watchlist.length >= 5) || (selected && watchlist.length <= 3)}
                            onChange={(event) => toggleAsset(asset.rwaId, event.target.checked)}
                          />
                          <span className="ticker-badge">{asset.symbol}</span>
                        </label>
                        <span className="telemetry-price tabular">
                          {chosenWrapper ? formatUsdPrice(chosenWrapper.price) : "—"}
                        </span>
                      </div>
                      <div className="asset-subrow">
                        <small className="asset-company" title={asset.name}>{asset.name}</small>
                        <span className="telemetry-vol tabular">
                          {chosenWrapper ? `${formatCompactUsd(chosenWrapper.volume24h)} 24h` : "Excluded"}
                        </span>
                      </div>
                    </div>

                    {item ? (
                      <div className="asset-controls">
                        <label>
                          Wrapper
                          <select
                            id={`wrapper-${asset.rwaId}`}
                            name={`wrapper-${asset.rwaId}`}
                            value={item.chosenCryptoId}
                            onChange={(event) => updateWrapper(asset.rwaId, Number(event.target.value))}
                          >
                            {asset.wrappers.map((wrapper) => (
                              <option value={wrapper.cryptoId} key={wrapper.cryptoId}>
                                {wrapper.issuerName} · {formatChain(wrapper.chain)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Position
                          <select
                            id={`position-${asset.rwaId}`}
                            name={`position-${asset.rwaId}`}
                            value={item.held ? "held" : "planned"}
                            onChange={(event) => updateHeld(asset.rwaId, event.target.value === "held")}
                          >
                            <option value="held">Held</option>
                            <option value="planned">Planned</option>
                          </select>
                        </label>
                      </div>
                    ) : (
                      <p className="asset-excluded-note">Excluded from drill · Check to include</p>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <section className="panel drill-panel" aria-labelledby="drill-heading">
            <div className="panel-header">
              <div className="panel-title-group">
                <div className="step-title-row">
                  <span className="step-badge">02</span>
                  <h2 id="drill-heading">Outage switch & continuity readout</h2>
                </div>
                <p className="subtle">Simulate one counterparty or settlement failure across your watchlist.</p>
              </div>
              {loading && <span className="syncing-pill">Syncing…</span>}
            </div>

            <div className="control-deck">
              <div className="outage-controls">
                <div className="control-field">
                  <span className="control-caption">Failure vector</span>
                  <div className="segmented" role="group" aria-label="Outage type">
                    {(["issuer", "chain"] as const).map((kind) => (
                      <button
                        type="button"
                        className={outageKind === kind ? "active" : ""}
                        aria-pressed={outageKind === kind}
                        onClick={() => setOutageKind(kind)}
                        key={kind}
                      >
                        {kind === "issuer" ? "Issuer" : "Chain"}
                      </button>
                    ))}
                  </div>
                </div>

                {outageKind === "issuer" ? (
                  <label htmlFor="issuer-outage">
                    Remove issuer
                    <select id="issuer-outage" name="issuer-outage" value={issuerOutage} onChange={(event) => setIssuerOutage(event.target.value)}>
                      {issuerOptions.map((issuer) => (
                        <option value={issuer.id} key={issuer.id}>
                          {issuer.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label htmlFor="chain-outage">
                    Remove chain
                    <select id="chain-outage" name="chain-outage" value={chainOutage} onChange={(event) => setChainOutage(event.target.value)}>
                      {chainOptions.map((chain) => (
                        <option value={chain} key={chain}>
                          {chain}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div className="control-field">
                  <span className="control-caption">Allowed-chain profile</span>
                  <div className="profile-buttons">
                    {(Object.keys(profiles) as ChainProfile[]).map((key) => (
                      <button
                        type="button"
                        key={key}
                        className={profile === key ? "active" : ""}
                        aria-pressed={profile === key}
                        onClick={() => setProfile(key)}
                      >
                        {profiles[key].label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="switch-row">
                  <input
                    id="outage-active"
                    name="outage-active"
                    type="checkbox"
                    role="switch"
                    checked={outageActive}
                    onChange={(event) => setOutageActive(event.target.checked)}
                    aria-label="Flip outage switch"
                  />
                  <span className="switch-visual" />
                  <span className="switch-copy">
                    <strong>{outageActive ? "Outage active" : "Outage off"}</strong>
                    <small>{outageActive ? "Stress applied" : "Baseline preview"}</small>
                  </span>
                </label>
              </div>

              <div className="routing-bar">
                <p className="routing-desc">{profiles[profile].description}</p>
                <div className="chain-chip-row" aria-label="Allowed destination networks">
                  {profiles[profile].shortChains.map((short) => (
                    <span className="micro-chain" key={short}>
                      {short}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {error && <p className="error-box">{error}</p>}

            {result && (
              <div className={loading ? "result-block is-syncing" : "result-block"}>
                <div className="readout-header">
                  <div>
                    <p className="eyebrow">Drill readout</p>
                    <h3>Holes first</h3>
                  </div>
                  <span className="scenario-tag">
                    {outageActive ? "After" : "Preview"}: remove {outageKind} {outageLabel}
                  </span>
                </div>

                <CountCards before={result.before} after={result.after} />

                <div className="coverage-block">
                  <div className="coverage-meta">
                    <span>Resilience breakdown</span>
                    <span className="coverage-summary tabular">{resilienceSummary}</span>
                  </div>
                  <div className="coverage-bar" role="img" aria-label={resilienceSummary}>
                    {(["none", "unknown", "alternative", "unaffected"] as const).map((verdict) => {
                      const count = result.after[verdict];
                      if (count <= 0 || totalDrillExposures <= 0) return null;
                      return (
                        <span
                          key={verdict}
                          className={`coverage-seg seg-${verdict}`}
                          style={{ width: `${(count / totalDrillExposures) * 100}%` }}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="exposure-table-wrap">
                  <div className="exposure-table-head" aria-hidden="true">
                    <span>Exposure</span>
                    <span>Verdict</span>
                    <span>Fallback route & rationale</span>
                    <span className="head-right">Evidence</span>
                  </div>
                  <div className="exposure-table" role="group" aria-label="Exposure drill results">
                    {orderedExposures.map((exposure) => {
                      const asset = assets.find((candidate) => candidate.rwaId === exposure.item.rwaId);
                      const chosenWrapper = asset?.wrappers.find((wrapper) => wrapper.cryptoId === exposure.item.chosenCryptoId);
                      const alt = exposure.alternative;
                      return (
                        <button
                          type="button"
                          className={`exposure-row ${exposure.verdict}`}
                          key={`${exposure.item.rwaId}-${exposure.item.chosenCryptoId}`}
                          onClick={(event) => {
                            event.currentTarget.focus();
                            setSelectedExposure(exposure);
                          }}
                        >
                          <span className="row-exposure-col">
                            <span className="row-symbol-line">
                              <strong>{asset?.symbol ?? `RWA ${exposure.item.rwaId}`}</strong>
                              <span className={exposure.item.held ? "pos-tag held" : "pos-tag planned"}>
                                {exposure.item.held ? "held" : "planned"}
                              </span>
                            </span>
                            <small>
                              {chosenWrapper ? `${chosenWrapper.issuerName} · ` : ""}
                              {exposure.item.chain}
                            </small>
                          </span>

                          <span className="row-badge-col">
                            <OutcomeBadge verdict={exposure.verdict} />
                          </span>

                          <span className="row-reason">
                            {alt ? (
                              <>
                                <span className="fallback-line">
                                  <span className="fallback-arrow">Fallback →</span>
                                  <strong>{alt.issuerName}</strong>
                                  <span className="chain-dot">· {formatChainLabel(alt.chain)}</span>
                                  <span className="fallback-metrics tabular">
                                    {formatUsdPrice(alt.price)} · {formatCompactUsd(alt.volume24h)} 24h
                                  </span>
                                </span>
                                <span className="reason-sub">{capitalizeText(exposure.reason)}</span>
                              </>
                            ) : (
                              <span>{capitalizeText(exposure.reason)}</span>
                            )}
                          </span>

                          <span className="row-inspect" aria-hidden="true">
                            <span>Inspect</span>
                            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                              <path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        <section id="differentiation" className="conviction-section" aria-labelledby="diff-heading">
          <div className="section-intro">
            <div>
              <p className="eyebrow">Category Differentiation</p>
              <h2 id="diff-heading">Why WrapDrill wins vs. price & portfolio trackers</h2>
            </div>
            <p className="section-sub">
              Market pages tell you what traded yesterday. WrapDrill verifies whether an institutional position actually has a liquid, contract-proven escape hatch if one issuer or chain fails.
            </p>
          </div>

          <div className="matrix-wrap">
            <table className="diff-matrix">
              <thead>
                <tr>
                  <th>Capability</th>
                  <th>Price Trackers (CMC / CoinGecko)</th>
                  <th>Portfolio Trackers (DeBank / Zerion)</th>
                  <th className="col-wrapdrill">WrapDrill (SIERA Labs)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Identity Resolution</td>
                  <td>Ticker search & aggregated token pages</td>
                  <td>Wallet token balances & ERC-20 heuristics</td>
                  <td className="col-wrapdrill">
                    <strong>Strict ID graph</strong> — matches CMC <code className="mono">rwa_id</code>, <code className="mono">issuer_id</code> & contract metadata
                  </td>
                </tr>
                <tr>
                  <td>Single-Failure Simulation</td>
                  <td>Static list; user cross-checks manually</td>
                  <td>No counterparty or chain outage drill</td>
                  <td className="col-wrapdrill">
                    <strong>1-switch outage drill</strong> — separates Unaffected, Alternative found, None found & Unknown
                  </td>
                </tr>
                <tr>
                  <td>Incomplete Metadata Policy</td>
                  <td>Displays partial rows without warning</td>
                  <td>Often infers or falls back silently</td>
                  <td className="col-wrapdrill">
                    <strong>Fail-closed Unknown</strong> — missing contract, issuer, price or 24h volume never fakes an exit
                  </td>
                </tr>
                <tr>
                  <td>Chain Mandate Compliance</td>
                  <td>Global filter only</td>
                  <td>Read-only view</td>
                  <td className="col-wrapdrill">
                    <strong>Policy-aware routing</strong> — test Broad chains vs. Ethereum-only compliance mandates
                  </td>
                </tr>
                <tr>
                  <td>Audit Provenance & Custody</td>
                  <td>Public web page; no drill export</td>
                  <td>Requires wallet/address tracking</td>
                  <td className="col-wrapdrill">
                    <strong>Per-row Evidence Drawer</strong> + copyable contracts · zero login, zero wallet, zero custody
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="use-cases" className="conviction-section" aria-labelledby="usecases-heading">
          <div className="section-intro">
            <div>
              <p className="eyebrow">Real-World Utility</p>
              <h2 id="usecases-heading">Who relies on WrapDrill before an incident hits</h2>
            </div>
            <p className="section-sub">
              Built for teams holding tokenized equities where wrapper lockups or bridge halts turn paper diversification into concentrated risk.
            </p>
          </div>

          <div className="cards-3col">
            <article className="info-card">
              <span className="card-kicker">01 · Treasury & Risk Committees</span>
              <h3>Eliminate hidden single-issuer concentration</h3>
              <p className="card-problem">
                <strong>Before:</strong> Holding NVDA, AAPL, and TSLA wrappers across multiple chains looks diversified until one issuer pauses mint/redeem.
              </p>
              <p className="card-solution">
                <strong>With WrapDrill:</strong> Flip one issuer switch to verify which equities retain different-issuer liquidity and expose single-points-of-failure immediately.
              </p>
            </article>

            <article className="info-card">
              <span className="card-kicker">02 · Compliance & Execution Desks</span>
              <h3>Stress-test restricted chain policies</h3>
              <p className="card-problem">
                <strong>Before:</strong> An institutional policy limited to Ethereum mainnet can silently strand positions whose only alternative sits on L2s or Solana.
              </p>
              <p className="card-solution">
                <strong>With WrapDrill:</strong> Toggle Broad chains vs. Ethereum-only in one click and inspect copyable fallback contracts, prices, and 24h volume.
              </p>
            </article>

            <article className="info-card">
              <span className="card-kicker">03 · RWA Issuers & CMC Builders</span>
              <h3>Audit metadata completeness fail-closed</h3>
              <p className="card-problem">
                <strong>Before:</strong> Wrappers missing documented contract addresses, issuer IDs, or active volume blend into headline listings.
              </p>
              <p className="card-solution">
                <strong>With WrapDrill:</strong> Missing evidence resolves strictly to <em>Unknown</em> with exact CMC API endpoint & field provenance visible in the drawer.
              </p>
            </article>
          </div>
        </section>

        <section id="architecture" className="conviction-section" aria-labelledby="arch-heading">
          <div className="section-intro">
            <div>
              <p className="eyebrow">Verified CMC API Architecture</p>
              <h2 id="arch-heading">Live Startup-tier CoinMarketCap pipeline & institutional wedge</h2>
            </div>
            <p className="section-sub">
              All market queries run through an isolated server proxy — API credentials never touch the browser.
            </p>
          </div>

          <div className="pipeline-grid">
            <div className="pipeline-step">
              <span className="pipeline-num">Step 01</span>
              <h3>Underlying Identity Map</h3>
              <code className="mono endpoint-tag">GET /v5/real-world-assets/map</code>
              <p>Resolves tokenized-stock underlyings to immutable CMC <code className="mono">rwa_id</code> values without string-matching tickers.</p>
            </div>

            <div className="pipeline-step">
              <span className="pipeline-num">Step 02</span>
              <h3>Wrappers, Issuers & Contracts</h3>
              <code className="mono endpoint-tag">quotes/latest + cryptocurrency/info</code>
              <p>Fetches wrapper IDs, issuer IDs, prices, 24h volume, and network contracts with 60s caching and explicit 403/429 refusal reporting. Excludes Growth-gated <code className="mono">/market-pairs/list</code>.</p>
            </div>

            <div className="pipeline-step">
              <span className="pipeline-num">Step 03</span>
              <h3>Deterministic Fail-Closed Engine</h3>
              <code className="mono endpoint-tag">POST /api/drill · Pure TypeScript Rules</code>
              <p>Requires different issuer, verified contract/network on an allowed chain, and positive price & 24h volume — ranking surviving routes by live 24h liquidity.</p>
            </div>
          </div>

          <div className="commercial-strip">
            <div className="commercial-col">
              <span className="commercial-pill live">Live Today</span>
              <p>Zero-custody tokenized-equity drill backed by live CoinMarketCap RWA endpoints, allowed-chain policy testing, and verifiable audit drawer.</p>
            </div>
            <div className="commercial-col">
              <span className="commercial-pill next">Institutional B2B Expansion</span>
              <p>Scheduled continuous risk-monitor alerts (webhooks/Slack), multi-asset RWA coverage (T-bills, bonds, commodities), and board-ready PDF/CSV continuity packs.</p>
            </div>
          </div>
        </section>

        <footer className="site-footer">
          <div className="footer-left">
            <span>SIERA Labs · WrapDrill</span>
            <span className="footer-sep" aria-hidden="true">·</span>
            <span>
              Data provided by <a href="https://coinmarketcap.com" target="_blank" rel="noreferrer">CoinMarketCap.com</a>
            </span>
          </div>
          <span>Only settings and IDs are stored locally in this browser · Zero wallet or custody</span>
        </footer>
      </main>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <a
          href="#drill-console"
          className={activeSection === "drill-console" ? "mobile-nav-item active" : "mobile-nav-item"}
          onClick={() => setActiveSection("drill-console")}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3L19 6V11.5C19 16 16 19.6 12 21C8 19.6 5 16 5 11.5V6L12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M9 12L11 14L15 10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Drill</span>
        </a>
        <a
          href="#differentiation"
          className={activeSection === "differentiation" ? "mobile-nav-item active" : "mobile-nav-item"}
          onClick={() => setActiveSection("differentiation")}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3L3 7.5L12 12L21 7.5L12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M3 12L12 16.5L21 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M3 16.5L12 21L21 16.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Why</span>
        </a>
        <a
          href="#use-cases"
          className={activeSection === "use-cases" ? "mobile-nav-item active" : "mobile-nav-item"}
          onClick={() => setActiveSection("use-cases")}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8" />
            <path d="M3.5 19.5C3.5 16.5 6 14.5 9 14.5C12 14.5 14.5 16.5 14.5 19.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="16.5" cy="9.5" r="2.3" stroke="currentColor" strokeWidth="1.7" />
            <path d="M16.5 14.5C18.8 14.5 20.5 16 20.5 18.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <span>Users</span>
        </a>
        <a
          href="#architecture"
          className={activeSection === "architecture" ? "mobile-nav-item active" : "mobile-nav-item"}
          onClick={() => setActiveSection("architecture")}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="4" y="4" width="16" height="6.5" rx="2" stroke="currentColor" strokeWidth="1.8" />
            <rect x="4" y="13.5" width="16" height="6.5" rx="2" stroke="currentColor" strokeWidth="1.8" />
            <circle cx="8" cy="7.2" r="1" fill="currentColor" />
            <circle cx="8" cy="16.7" r="1" fill="currentColor" />
          </svg>
          <span>Proof</span>
        </a>
      </nav>

      <EvidenceDrawer
        exposure={selectedExposure}
        endpointFields={result?.endpointFields ?? {}}
        refusals={result?.refusals ?? []}
        assetSymbol={
          selectedExposure
            ? assets.find((asset) => asset.rwaId === selectedExposure.item.rwaId)?.symbol
            : undefined
        }
        onClose={closeDrawer}
      />
    </div>
  );
}
