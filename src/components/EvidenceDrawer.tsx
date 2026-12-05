"use client";

import { useEffect, useRef, useState } from "react";
import type { CmcRefusal, ExposureResult } from "@/lib/types";
import { OutcomeBadge } from "./OutcomeSummary";

interface EvidenceDrawerProps {
  exposure: ExposureResult | null;
  endpointFields: Record<string, string[]>;
  refusals: CmcRefusal[];
  assetSymbol?: string;
  onClose: () => void;
}

function Value({ value }: { value: string | number | null }) {
  return <span>{value ?? "not provided"}</span>;
}

function capitalizeText(text: string): string {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function CopyButton({
  value,
  fieldKey,
  copiedKey,
  onCopy,
}: {
  value: string | number | null;
  fieldKey: string;
  copiedKey: string | null;
  onCopy: (key: string, text: string) => void;
}) {
  if (value === null || value === "") return null;
  const copied = copiedKey === fieldKey;
  return (
    <button
      type="button"
      className={copied ? "copy-btn copied" : "copy-btn"}
      onClick={() => onCopy(fieldKey, String(value))}
      aria-label={copied ? "Copied" : `Copy ${fieldKey}`}
    >
      {copied ? (
        <>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3.5 8.5L6.5 11.5L12.5 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Copied</span>
        </>
      ) : (
        <>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
            <path d="M10.5 3.5H4A1.5 1.5 0 0 0 2.5 5v6.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <span>Copy</span>
        </>
      )}
    </button>
  );
}

export function EvidenceDrawer({ exposure, endpointFields, refusals, assetSymbol, onClose }: EvidenceDrawerProps) {
  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setCopiedKey(null);
  }, [exposure]);

  useEffect(() => {
    if (!exposure) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab" || !drawerRef.current) return;

      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const focusIsOutside = !drawerRef.current.contains(active);

      if (event.shiftKey && (active === first || focusIsOutside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || focusIsOutside)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, [exposure, onClose]);

  const handleCopy = (key: string, text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1500);
  };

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
        ref={drawerRef}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <p className="eyebrow">Audit evidence</p>
            <h2>{assetSymbol ? `${assetSymbol} evidence` : `Underlying ${evidence.underlyingId}`}</h2>
          </div>
          <div className="drawer-header-actions">
            <kbd className="kbd-hint">ESC</kbd>
            <button ref={closeButtonRef} className="drawer-close-btn" type="button" onClick={onClose} aria-label="Close evidence drawer">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M4 4L12 12M12 4L4 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        <div className={`drawer-section drawer-verdict ${exposure.verdict}`}>
          <OutcomeBadge verdict={exposure.verdict} />
          <p>{capitalizeText(exposure.reason)}</p>
        </div>

        <dl className="evidence-grid">
          <div>
            <dt>Underlying ID</dt>
            <dd className="mono tabular"><Value value={evidence.underlyingId} /></dd>
          </div>
          <div>
            <dt>Wrapper crypto ID</dt>
            <dd className="mono tabular"><Value value={evidence.wrapperCryptoId} /></dd>
          </div>
          <div>
            <dt className="dt-with-action">
              <span>Issuer ID</span>
              <CopyButton value={evidence.issuerId} fieldKey="issuer ID" copiedKey={copiedKey} onCopy={handleCopy} />
            </dt>
            <dd className="mono"><Value value={evidence.issuerId} /></dd>
          </div>
          <div>
            <dt>Network</dt>
            <dd>{evidence.chain ? <span className="chain-chip">{evidence.chain}</span> : <span>not provided</span>}</dd>
          </div>
          <div className="evidence-span-2">
            <dt className="dt-with-action">
              <span>Contract</span>
              <CopyButton value={evidence.contractAddress} fieldKey="contract address" copiedKey={copiedKey} onCopy={handleCopy} />
            </dt>
            <dd className="mono"><Value value={evidence.contractAddress} /></dd>
          </div>
          <div>
            <dt>Price signal</dt>
            <dd className="tabular">{evidence.price === null ? "not provided" : `$${evidence.price.toFixed(2)}`}</dd>
          </div>
          <div>
            <dt>24h volume signal</dt>
            <dd className="tabular">{evidence.volume24h === null ? "not provided" : `$${evidence.volume24h.toLocaleString()}`}</dd>
          </div>
          <div className="evidence-span-2">
            <dt>Fetch time</dt>
            <dd className="tabular">{new Date(evidence.fetchedAt).toLocaleString()}</dd>
          </div>
        </dl>

        {exposure.alternative && (
          <div className="drawer-section alternative-box">
            <div className="alt-box-header">
              <h3>Alternative wrapper</h3>
              {exposure.alternative.chain && <span className="chain-chip sky">{exposure.alternative.chain}</span>}
            </div>
            <p className="alt-summary">
              {exposure.alternative.issuerName} · issuer ID {exposure.alternative.issuerId ?? "not provided"} · crypto ID{" "}
              {exposure.alternative.cryptoId} · {exposure.alternative.chain ?? "not provided"}
            </p>
            <div className="alt-contract-row">
              <span className="mono">{exposure.alternative.contractAddress ?? "contract not provided"}</span>
              <CopyButton
                value={exposure.alternative.contractAddress}
                fieldKey="alternative contract"
                copiedKey={copiedKey}
                onCopy={handleCopy}
              />
            </div>
            <div className="alt-metrics">
              <div>
                <span>Price signal</span>
                <strong className="tabular">
                  {exposure.alternative.price === null ? "not provided" : `$${exposure.alternative.price.toFixed(2)}`}
                </strong>
              </div>
              <div>
                <span>24h volume signal</span>
                <strong className="tabular">
                  {exposure.alternative.volume24h === null ? "not provided" : `$${exposure.alternative.volume24h.toLocaleString()}`}
                </strong>
              </div>
            </div>
          </div>
        )}

        <div className="drawer-section">
          <h3>Endpoint and fields</h3>
          <p className="mono endpoint-box">{evidence.endpoint}</p>
          <div className="field-list">
            {fields.map((field) => (
              <span key={field}>{field}</span>
            ))}
          </div>
        </div>

        <div className="drawer-section">
          <h3>API refusals</h3>
          {refusals.length === 0 ? (
            <div className="refusal-clear">
              <span className="refusal-clear-dot" aria-hidden="true" />
              <p>No refusals returned for this drill.</p>
            </div>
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
