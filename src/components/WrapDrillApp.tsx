"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fixtureAssets, seededWatchlist } from "@/lib/fixtures";
import type { CmcRefusal, DrillResult, ExposureResult, OutageKind, WatchlistItem } from "@/lib/types";
import { EvidenceDrawer } from "./EvidenceDrawer";
import { CountCards, OutcomeBadge } from "./OutcomeSummary";

type DrillResponse = DrillResult & {
  dataMode: "fixture" | "live";
  refusals: CmcRefusal[];
  endpointFields: Record<string, string[]>;
};

type ChainProfile = "broad" | "ethereum";

const profiles: Record<ChainProfile, { label: string; chains: string[]; description: string }> = {
  broad: {
    label: "Broad EVM",
    chains: ["ethereum", "arbitrum", "base", "polygon", "bsc"],
    description: "Allows major EVM networks in the fixture universe.",
  },
  ethereum: {
    label: "Ethereum only",
    chains: ["ethereum"],
    description: "Restricts alternatives to Ethereum mainnet.",
  },
};

const storageKey = "wrapdrill.settings.v1";

interface StoredSettings {
  watchlist: WatchlistItem[];
  issuerOutage: string;
  chainOutage: string;
  outageKind: OutageKind;
  outageActive: boolean;
  profile: ChainProfile;
}

function formatChain(chain: string | null) {
  return chain ?? "unknown network";
}

function readStoredSettings(): StoredSettings | null {
  try {
    const stored = window.localStorage.getItem(storageKey);
    return stored ? (JSON.parse(stored) as StoredSettings) : null;
  } catch {
    return null;
  }
}

function writeStoredSettings(settings: StoredSettings) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    // Settings persistence is optional; blocked browser storage must not stop the drill.
  }
}

export default function WrapDrillApp() {
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(seededWatchlist);
  const [outageKind, setOutageKind] = useState<OutageKind>("issuer");
  const [issuerOutage, setIssuerOutage] = useState("7101");
  const [chainOutage, setChainOutage] = useState("arbitrum");
  const [outageActive, setOutageActive] = useState(true);
  const [profile, setProfile] = useState<ChainProfile>("broad");
  const [result, setResult] = useState<DrillResponse | null>(null);
  const [selectedExposure, setSelectedExposure] = useState<ExposureResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const closeDrawer = useCallback(() => setSelectedExposure(null), []);

  const issuerOptions = useMemo(() => {
    const issuers = new Map<string, string>();
    fixtureAssets.flatMap((asset) => asset.wrappers).forEach((wrapper) => {
      issuers.set(String(wrapper.issuerId), wrapper.issuerName);
    });
    return [...issuers.entries()].map(([id, name]) => ({ id, name }));
  }, []);

  const chainOptions = useMemo(
    () => [...new Set(fixtureAssets.flatMap((asset) => asset.wrappers.map((wrapper) => wrapper.chain)).filter(Boolean))] as string[],
    [],
  );

  useEffect(() => {
    const parsed = readStoredSettings();
    if (parsed) {
      if (Array.isArray(parsed.watchlist) && parsed.watchlist.length >= 3 && parsed.watchlist.length <= 5) {
        setWatchlist(parsed.watchlist);
      }
      if (parsed.issuerOutage) setIssuerOutage(parsed.issuerOutage);
      if (parsed.chainOutage) setChainOutage(parsed.chainOutage);
      if (parsed.outageKind === "issuer" || parsed.outageKind === "chain") setOutageKind(parsed.outageKind);
      if (typeof parsed.outageActive === "boolean") setOutageActive(parsed.outageActive);
      if (parsed.profile === "broad" || parsed.profile === "ethereum") setProfile(parsed.profile);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const outage = { kind: outageKind, id: outageKind === "issuer" ? issuerOutage : chainOutage };
    writeStoredSettings({ watchlist, issuerOutage, chainOutage, outageKind, outageActive, profile });
    setResult(null);
    setSelectedExposure(null);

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
        if (!response.ok) throw new Error((await response.json()).error ?? "Drill request failed.");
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
    const asset = fixtureAssets.find((candidate) => candidate.rwaId === rwaId);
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
        const asset = fixtureAssets.find((candidate) => candidate.rwaId === rwaId);
        const wrapper = asset?.wrappers[0];
        if (!wrapper) return current;
        return [...current, { rwaId, chosenCryptoId: wrapper.cryptoId, chain: wrapper.chain ?? "unknown", held: false }];
      }
      if (current.length <= 3) return current;
      return current.filter((item) => item.rwaId !== rwaId);
    });
  }

  const selectedIssuerName = issuerOptions.find((issuer) => issuer.id === issuerOutage)?.name ?? issuerOutage;
  const outageLabel = outageKind === "issuer" ? selectedIssuerName : chainOutage;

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
        <span className={result?.dataMode === "live" ? "live-pill" : "fixture-pill"}>
          {result?.dataMode === "live" ? "Live CMC data" : "Fixture mode — synthetic evidence"}
        </span>
        <span>Identity is matched only by underlying, issuer, wrapper, chain, and contract IDs — never inferred from a ticker.</span>
      </section>

      <div className="workspace-grid">
        <section className="panel setup-panel" aria-labelledby="setup-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Step 1</p>
              <h2 id="setup-heading">Seeded judge profile</h2>
            </div>
            <span className="subtle">3–5 equities · no login · no wallet · no balances</span>
          </div>

          <div className="asset-list">
            {fixtureAssets.map((asset) => {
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
                {result.exposures.map((exposure) => {
                  const asset = fixtureAssets.find((candidate) => candidate.rwaId === exposure.item.rwaId);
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
        dataMode={result?.dataMode ?? "fixture"}
        assetSymbol={
          selectedExposure
            ? fixtureAssets.find((asset) => asset.rwaId === selectedExposure.item.rwaId)?.symbol
            : undefined
        }
        onClose={closeDrawer}
      />
    </main>
  );
}
