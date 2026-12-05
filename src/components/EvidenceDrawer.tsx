import { useEffect } from "react";
import type { CmcRefusal, ExposureResult } from "@/lib/types";
import { OutcomeBadge } from "./OutcomeSummary";

interface EvidenceDrawerProps {
  exposure: ExposureResult | null;
  endpointFields: Record<string, string[]>;
  refusals: CmcRefusal[];
  dataMode: "fixture" | "live";
  assetSymbol?: string;
  onClose: () => void;
}

function Value({ value }: { value: string | number | null }) {
  return <span>{value ?? "not provided"}</span>;
}

export function EvidenceDrawer({ exposure, endpointFields, refusals, dataMode, assetSymbol, onClose }: EvidenceDrawerProps) {
  useEffect(() => {
    if (!exposure) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [exposure, onClose]);

  if (!exposure) return null;
  const { evidence } = exposure;
  const fields = endpointFields[evidence.endpoint] ?? [];

  return (
    <div className="drawer-backdrop" role="presentation" onClick={onClose}>
      <aside
        className="evidence-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Exposure evidence"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <p className="eyebrow">Evidence drawer</p>
            <h2>{assetSymbol ? `${assetSymbol} evidence` : `Underlying ${evidence.underlyingId}`}</h2>
          </div>
          <button className="ghost-button" type="button" onClick={onClose} aria-label="Close evidence drawer">
            ×
          </button>
        </div>

        <div className="drawer-section">
          <OutcomeBadge verdict={exposure.verdict} />
          <p>{exposure.reason}</p>
          {dataMode === "fixture" && (
            <p className="fixture-warning">
              Fixture evidence is synthetic and clearly non-live. It must not be presented as live CoinMarketCap evidence.
            </p>
          )}
        </div>

        <dl className="evidence-grid">
          <div>
            <dt>Underlying ID</dt>
            <dd><Value value={evidence.underlyingId} /></dd>
          </div>
          <div>
            <dt>Wrapper crypto ID</dt>
            <dd><Value value={evidence.wrapperCryptoId} /></dd>
          </div>
          <div>
            <dt>Issuer ID</dt>
            <dd><Value value={evidence.issuerId} /></dd>
          </div>
          <div>
            <dt>Contract</dt>
            <dd className="mono"><Value value={evidence.contractAddress} /></dd>
          </div>
          <div>
            <dt>Network</dt>
            <dd><Value value={evidence.chain} /></dd>
          </div>
          <div>
            <dt>Price signal</dt>
            <dd>{evidence.price === null ? "not provided" : `$${evidence.price.toFixed(2)}`}</dd>
          </div>
          <div>
            <dt>24h volume signal</dt>
            <dd>{evidence.volume24h === null ? "not provided" : `$${evidence.volume24h.toLocaleString()}`}</dd>
          </div>
          <div>
            <dt>Fetch time</dt>
            <dd>{new Date(evidence.fetchedAt).toLocaleString()}</dd>
          </div>
        </dl>

        {exposure.alternative && (
          <div className="drawer-section alternative-box">
            <h3>Alternative wrapper</h3>
            <p>
              {exposure.alternative.issuerName} · crypto ID {exposure.alternative.cryptoId} · {exposure.alternative.chain}
            </p>
            <p className="mono">{exposure.alternative.contractAddress ?? "contract not provided"}</p>
            <p>
              Price signal {exposure.alternative.price === null ? "not provided" : `$${exposure.alternative.price.toFixed(2)}`} · 24h volume signal{" "}
              {exposure.alternative.volume24h === null ? "not provided" : `$${exposure.alternative.volume24h.toLocaleString()}`}
            </p>
          </div>
        )}

        <div className="drawer-section">
          <h3>Endpoint and fields</h3>
          <p className="mono">{evidence.endpoint}</p>
          <div className="field-list">
            {fields.map((field) => (
              <span key={field}>{field}</span>
            ))}
          </div>
        </div>

        <div className="drawer-section">
          <h3>API refusals</h3>
          {refusals.length === 0 ? (
            <p>No refusals returned for this drill.</p>
          ) : (
            refusals.map((refusal) => (
              <div className="refusal" key={`${refusal.endpoint}-${refusal.status}`}>
                <strong>{refusal.status}</strong>
                <span className="mono">{refusal.endpoint}</span>
                <p>{refusal.message}</p>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
