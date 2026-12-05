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
  return <span className={`outcome-badge ${meta.className}`}>{meta.label}</span>;
}

export function CountCards({ before, after }: { before: DrillCounts; after: DrillCounts }) {
  const verdicts: Verdict[] = ["none", "unknown", "alternative", "unaffected"];
  return (
    <div className="count-grid" aria-label="Before and after exposure counts">
      {verdicts.map((verdict) => (
        <div className={`count-card ${outcomeMeta[verdict].className}`} key={verdict} data-testid={`count-${verdict}`}>
          <span className="count-label">{outcomeMeta[verdict].label}</span>
          <strong>{after[verdict]}</strong>
          <span className="before-count">before {before[verdict]}</span>
        </div>
      ))}
    </div>
  );
}
