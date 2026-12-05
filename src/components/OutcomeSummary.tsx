import React from "react";
import type { DrillCounts, Verdict } from "@/lib/types";

export const outcomeMeta: Record<Verdict, { label: string; className: string }> = {
  unaffected: { label: "Unaffected", className: "outcome-unaffected" },
  alternative: { label: "Alternative found", className: "outcome-alternative" },
  none: { label: "None found", className: "outcome-none" },
  unknown: { label: "Unknown", className: "outcome-unknown" },
};

export function OutcomeBadge({ verdict }: { verdict: Verdict }) {
  const meta = outcomeMeta[verdict];
  return (
    <span className={`outcome-badge ${meta.className}`}>
      <span className="badge-dot" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function CountCards({ before, after }: { before: DrillCounts; after: DrillCounts }) {
  const verdicts: Verdict[] = ["none", "unknown", "alternative", "unaffected"];
  return (
    <div className="count-grid" aria-label="Before and after exposure counts">
      {verdicts.map((verdict) => {
        const delta = after[verdict] - before[verdict];
        return (
          <div className={`count-card ${outcomeMeta[verdict].className}`} key={verdict} data-testid={`count-${verdict}`}>
            <div className="count-card-top">
              <span className="count-label">{outcomeMeta[verdict].label}</span>
              <span className="count-indicator" aria-hidden="true" />
            </div>
            <strong>{after[verdict]}</strong>
            <div className="count-meta">
              <span className="before-count">before {before[verdict]}</span>
              {delta !== 0 && (
                <span className={delta > 0 ? "count-delta up" : "count-delta down"}>
                  {delta > 0 ? `+${delta}` : `${delta}`}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
