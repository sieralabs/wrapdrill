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

const profiles: Record<ChainProfile, { label: string; chains: string[]; description: string }> = {
  broad: {
    label: "Broad chains",
    chains: ["ethereum", "solana", "arbitrum", "base", "polygon", "bnb", "hyperliquid"],
    description: "Allows the major networks currently used by tracked tokenized-stock wrappers.",
  },
  ethereum: {
    label: "Ethereum only",
    chains: ["ethereum"],
    description: "Restricts alternatives to Ethereum mainnet.",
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

function formatChain(chain: string | null) {
  return chain ?? "unknown network";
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
      // A replacement wrapper is not the wrapper the user marked as held.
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
  const closeDrawer = useCallback(() => setSelectedExposure(null), []);

  const issuerOptions = useMemo(() => issuerOptionsFor(assets), [assets]);
  const chainOptions = useMemo(() => chainOptionsFor(assets), [assets]);
  const orderedExposures = useMemo(
    () => [...(result?.exposures ?? [])].sort((left, right) => exposureVerdictOrder[left.verdict] - exposureVerdictOrder[right.verdict]),
    [result],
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
    setResult(null);
    setSelectedExposure(null);
    setLoading(false);

    const outageId = outageKind === "issuer" ? issuerOutage : chainOutage;
    if (watchlist.length < 3 || !outageId) return;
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

  const selectedIssuerName = issuerOptions.find((issuer) => issuer.id === issuerOutage)?.name ?? issuerOutage;
  const outageLabel = outageKind === "issuer" ? selectedIssuerName : chainOutage;
  const liveStatus = assetsError ? "Live data unavailable" : assetsLoading ? "Loading live CMC data" : "Live CMC data";

  return (
    <main className="app-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">SIERA Labs · Real World Assets</p>
          <h1>WrapDrill</h1>
          <p className="hero-copy">
            If one issuer or chain goes down, which exposures still have a CoinMarketCap-tracked alternative?
          </p>
        </div>
        <div className="attribution">
          <span>Data provided by</span>
          <a href="https://coinmarketcap.com" target="_blank" rel="noreferrer">
            CoinMarketCap.com
          </a>
        </div>
      </header>

      <section className="mode-strip" aria-label="Data mode">
        <span className={assets.length > 0 && !assetsError ? "live-pill" : "status-pill"}>{liveStatus}</span>
        <span>Identity is matched only by underlying, issuer, wrapper, chain, and contract IDs — never inferred from a ticker.</span>
      </section>

      <div className="workspace-grid">
        <section className="panel setup-panel" aria-labelledby="setup-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Step 1</p>
              <h2 id="setup-heading">Live judge profile</h2>
            </div>
            <span className="subtle">3–5 equities · no login · no wallet · no balances</span>
          </div>

          {assetsLoading && <p className="subtle">Loading live CoinMarketCap stock RWAs…</p>}
          {assetsError && <p className="error-box">{assetsError}</p>}

          <div className="asset-list">
            {assets.map((asset) => {
              const item = watchlist.find((candidate) => candidate.rwaId === asset.rwaId);
              const selected = selectedIds.has(asset.rwaId);
              return (
                <article className={selected ? "asset-card selected" : "asset-card"} key={asset.rwaId}>
                  <label className="asset-toggle">
                    <input
                      id={`asset-${asset.rwaId}`}
                      name={`asset-${asset.rwaId}`}
                      type="checkbox"
                      checked={selected}
                      disabled={(!selected && watchlist.length >= 5) || (selected && watchlist.length <= 3)}
                      onChange={(event) => toggleAsset(asset.rwaId, event.target.checked)}
                    />
                    <span>
                      <strong>{asset.symbol}</strong>
                      <small>{asset.name}</small>
                    </span>
                  </label>
                  {item && (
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
                  )}
                </article>
              );
            })}
          </div>
        </section>

        <section className="panel drill-panel" aria-labelledby="drill-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Step 2</p>
              <h2 id="drill-heading">One outage switch</h2>
            </div>
          </div>

          <div className="outage-controls">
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

            {outageKind === "issuer" ? (
              <label>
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
              <label>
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
              <strong>{outageActive ? "Outage active" : "Outage off"}</strong>
            </label>
          </div>

          <div className="profile-box">
            <h3>Allowed-chain profile</h3>
            <div className="profile-buttons">
              {(Object.keys(profiles) as ChainProfile[]).map((key) => (
                <button type="button" key={key} className={profile === key ? "active" : ""} aria-pressed={profile === key} onClick={() => setProfile(key)}>
                  {profiles[key].label}
                </button>
              ))}
            </div>
            <p>{profiles[profile].description}</p>
          </div>

          {error && <p className="error-box">{error}</p>}
          {loading && <p className="subtle">Running drill…</p>}

          {result && (
            <div className="result-block">
              <div className="section-heading compact">
                <div>
                  <p className="eyebrow">Drill readout</p>
                  <h2>Holes first</h2>
                </div>
                <span className="subtle">
                  {outageActive ? "After" : "Preview"}: remove {outageKind} {outageLabel}
                </span>
              </div>
              <CountCards before={result.before} after={result.after} />
              <div className="exposure-table" role="group" aria-label="Exposure drill results">
                {orderedExposures.map((exposure) => {
                  const asset = assets.find((candidate) => candidate.rwaId === exposure.item.rwaId);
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
                      <span>
                        <strong>{asset?.symbol ?? `RWA ${exposure.item.rwaId}`}</strong>
                        <small>{exposure.item.held ? "held" : "planned"} · {exposure.item.chain}</small>
                      </span>
                      <OutcomeBadge verdict={exposure.verdict} />
                      <span className="row-reason">{exposure.reason}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      <footer>
        <span>
          Data provided by <a href="https://coinmarketcap.com" target="_blank" rel="noreferrer">CoinMarketCap.com</a>
        </span>
        <span>Only settings and IDs are stored locally in this browser.</span>
      </footer>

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
    </main>
  );
}
