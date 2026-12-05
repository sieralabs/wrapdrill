import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CountCards, OutcomeBadge, outcomeMeta } from "../src/components/OutcomeSummary";
import type { Verdict } from "../src/lib/types";

describe("outcome components", () => {
  it("renders a distinct label for each of the four outcomes", () => {
    const verdicts: Verdict[] = ["unaffected", "alternative", "none", "unknown"];

    for (const verdict of verdicts) {
      const html = renderToStaticMarkup(React.createElement(OutcomeBadge, { verdict }));
      expect(html).toContain(outcomeMeta[verdict].label);
      expect(html).toContain(`outcome-${verdict}`);
    }
  });

  it("renders before and after counts for every outcome", () => {
    const before = { unaffected: 4, alternative: 0, none: 0, unknown: 1 };
    const after = { unaffected: 1, alternative: 2, none: 1, unknown: 1 };
    const html = renderToStaticMarkup(React.createElement(CountCards, { before, after }));

    expect(html).toContain('data-testid="count-none"');
    expect(html).toContain('data-testid="count-unknown"');
    expect(html).toContain('data-testid="count-alternative"');
    expect(html).toContain('data-testid="count-unaffected"');
    expect(html).toContain("before 4");
    expect(html.match(/<strong>1<\/strong>/g)).toHaveLength(3);
    expect(html).toContain("<strong>2</strong>");
  });
});
