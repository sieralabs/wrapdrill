import { describe, expect, it } from "vitest";
import type { RwaAsset, WatchlistItem, Wrapper } from "../types";
import {
  chainOutageAssets,
  chainOutageFixture,
  fixtureCases,
  fixtureFetchedAt,
  fixtureWatchlist,
  issuerOutageAssets,
  issuerOutageFixture,
} from "./fixtures";
import { runDrill } from "./rule";

function wrapper(partial: Partial<Wrapper>): Wrapper {
  return {
    cryptoId: 1,
    issuerId: 10,
    issuerName: "Issuer A",
    contractAddress: "0xabc",
    chain: "ethereum",
    price: 100,
    volume24h: 1000,
    ...partial,
  };
}

function asset(partial: Partial<RwaAsset>): RwaAsset {
  return {
    rwaId: 1,
    name: "Example Corp",
    symbol: "EXMP",
    assetType: "stock",
    wrappers: [],
    ...partial,
  };
}

function item(partial: Partial<WatchlistItem>): WatchlistItem {
  return { rwaId: 1, chosenCryptoId: 1, chain: "ethereum", held: true, ...partial };
}

function mutateWrapper(assets: RwaAsset[], rwaId: number, cryptoId: number, patch: Partial<Wrapper>): RwaAsset[] {
  return assets.map((currentAsset) =>
    currentAsset.rwaId === rwaId
      ? {
          ...currentAsset,
          wrappers: currentAsset.wrappers.map((currentWrapper) =>
            currentWrapper.cryptoId === cryptoId ? { ...currentWrapper, ...patch } : currentWrapper,
          ),
        }
      : currentAsset,
  );
}

describe("WrapDrill rule engine", () => {
  it("produces the expected verdicts for both contrasting fixture cases", () => {
    for (const fixtureCase of Object.values(fixtureCases)) {
      const result = runDrill(fixtureWatchlist, fixtureCase.assets(), fixtureCase.outage, {
        fetchedAt: fixtureFetchedAt,
      });
      expect(result.exposures.map((exposure) => exposure.verdict)).toEqual(fixtureCase.expectedVerdicts);
    }
  });

  it("accepts an alternative only with shared rwa_id, different issuer, unaffected chain, contract, price, and volume", () => {
    const result = runDrill(fixtureWatchlist, issuerOutageAssets(), issuerOutageFixture, {
      fetchedAt: fixtureFetchedAt,
    });
    const nvidia = result.exposures[0];

    expect(nvidia.verdict).toBe("alternative");
    expect(nvidia.alternative?.issuerId).toBe(20);
    expect(nvidia.alternative?.chain).toBe("base");
    expect(nvidia.evidence.wrapperCryptoId).toBe(9001);
    expect(nvidia.evidence.issuerId).toBe(10);
    expect(nvidia.evidence.price).toBeGreaterThan(0);
    expect(nvidia.evidence.volume24h).toBeGreaterThan(0);
    expect(nvidia.evidence.endpoint).toContain("/v5/real-world-assets/quotes/latest");
    expect(nvidia.evidence.endpoint).toContain("/v2/cryptocurrency/info");
  });

  it("rejects a same-issuer candidate even when its market data is positive", () => {
    const result = runDrill(fixtureWatchlist, issuerOutageAssets(), issuerOutageFixture, {
      fetchedAt: fixtureFetchedAt,
    });
    const apple = result.exposures[1];

    expect(apple.verdict).toBe("none");
    expect(apple.reason).toContain("same issuer");
  });

  it("distinguishes zero volume (none) from missing volume (unknown)", () => {
    const zeroResult = runDrill(fixtureWatchlist, chainOutageAssets(), chainOutageFixture, {
      fetchedAt: fixtureFetchedAt,
    });
    expect(zeroResult.exposures[3].verdict).toBe("none");

    const missingVolumeAssets = mutateWrapper(chainOutageAssets(), 103, 9032, { volume24h: null });
    const missingResult = runDrill(fixtureWatchlist, missingVolumeAssets, chainOutageFixture, {
      fetchedAt: fixtureFetchedAt,
    });
    expect(missingResult.exposures[3].verdict).toBe("unknown");
    expect(missingResult.exposures[3].reason).toContain("missing token-level 24h volume");
  });

  it("returns unknown for partial contract or network evidence", () => {
    const result = runDrill(fixtureWatchlist, issuerOutageAssets(), issuerOutageFixture, {
      fetchedAt: fixtureFetchedAt,
    });

    expect(result.exposures[3].verdict).toBe("unknown");
    expect(result.exposures[3].reason).toContain("platform network metadata");
  });

  it("returns none, not unknown, when every returned candidate is disqualified by observed evidence", () => {
    const chosen = wrapper({ cryptoId: 1, issuerId: 10 });
    const candidate = wrapper({ cryptoId: 2, issuerId: 20, volume24h: 0 });
    const result = runDrill(
      [item({})],
      [asset({ wrappers: [chosen, candidate] })],
      { kind: "issuer", id: "10" },
      { fetchedAt: fixtureFetchedAt },
    );

    expect(result.exposures[0].verdict).toBe("none");
  });

  it("returns unknown when the chosen wrapper or underlying evidence is absent", () => {
    const missingChosen = runDrill(
      [item({ chosenCryptoId: 999 })],
      [asset({ wrappers: [wrapper({})] })],
      { kind: "issuer", id: "10" },
      { fetchedAt: fixtureFetchedAt },
    );
    expect(missingChosen.exposures[0].verdict).toBe("unknown");

    const missingAsset = runDrill(
      [item({ rwaId: 99 })],
      [asset({ wrappers: [wrapper({})] })],
      { kind: "issuer", id: "10" },
      { fetchedAt: fixtureFetchedAt },
    );
    expect(missingAsset.exposures[0].verdict).toBe("unknown");
    expect(missingAsset.exposures[0].reason).toContain("not inferred from a ticker");
  });

  it("does not infer identity from duplicate tickers and resolves exposures by rwa_id", () => {
    const first = asset({
      rwaId: 1,
      symbol: "DUP",
      name: "First Duplicate",
      wrappers: [wrapper({ cryptoId: 1, issuerId: 30 })],
    });
    const second = asset({
      rwaId: 2,
      symbol: "DUP",
      name: "Second Duplicate",
      wrappers: [wrapper({ cryptoId: 2, issuerId: 30 })],
    });
    const result = runDrill(
      [item({ rwaId: 1, chosenCryptoId: 1 }), item({ rwaId: 2, chosenCryptoId: 2 })],
      [first, second],
      { kind: "issuer", id: "10" },
      { fetchedAt: fixtureFetchedAt },
    );

    expect(result.exposures.map((exposure) => exposure.verdict)).toEqual(["unaffected", "unaffected"]);
    expect(result.exposures.map((exposure) => exposure.evidence.underlyingId)).toEqual([1, 2]);
  });

  it("handles repeated watchlist rows deterministically", () => {
    const repeated = [item({}), item({})];
    const result = runDrill(
      repeated,
      [asset({ wrappers: [wrapper({})] })],
      { kind: "issuer", id: "99" },
      { fetchedAt: fixtureFetchedAt },
    );

    expect(result.exposures).toHaveLength(2);
    expect(result.exposures[0].verdict).toBe("unaffected");
    expect(result.exposures[1].verdict).toBe("unaffected");
  });

  it("returns unknown when the watchlist chain conflicts with documented platform evidence", () => {
    const result = runDrill(
      [item({ chain: "base" })],
      [asset({ wrappers: [wrapper({ chain: "ethereum" })] })],
      { kind: "chain", id: "ethereum" },
      { fetchedAt: fixtureFetchedAt },
    );

    expect(result.exposures[0].verdict).toBe("unknown");
    expect(result.exposures[0].reason).toContain("conflicts");
  });

  it("compares opaque issuer IDs canonically across numeric, string, and hexadecimal casing forms", () => {
    const chosen = wrapper({ cryptoId: 1, issuerId: "68904c24aaaa55bb91a634f4" });
    const sameIssuerCandidate = wrapper({ cryptoId: 2, issuerId: "68904C24AAAA55BB91A634F4" });
    const result = runDrill(
      [item({})],
      [asset({ wrappers: [chosen, sameIssuerCandidate] })],
      { kind: "issuer", id: "68904c24aaaa55bb91a634f4" },
      { fetchedAt: fixtureFetchedAt },
    );

    expect(result.exposures[0].verdict).toBe("none");
    expect(result.exposures[0].reason).toContain("same issuer");
  });

  it("rejects candidates on the removed chain and respects an explicit allowed-chain set", () => {
    const chosen = wrapper({ cryptoId: 1, issuerId: 10, chain: "ethereum" });
    const affectedChainCandidate = wrapper({ cryptoId: 2, issuerId: 20, chain: "ethereum" });
    const removedChain = runDrill(
      [item({})],
      [asset({ wrappers: [chosen, affectedChainCandidate] })],
      { kind: "chain", id: "ethereum" },
      { fetchedAt: fixtureFetchedAt },
    );
    expect(removedChain.exposures[0].verdict).toBe("none");

    const baseCandidate = wrapper({ cryptoId: 3, issuerId: 20, chain: "base" });
    const disallowed = runDrill(
      [item({})],
      [asset({ wrappers: [chosen, baseCandidate] })],
      { kind: "issuer", id: "10" },
      { fetchedAt: fixtureFetchedAt, allowedChains: ["ethereum", "solana"] },
    );
    expect(disallowed.exposures[0].verdict).toBe("none");
    expect(disallowed.exposures[0].reason).toContain("configured allowed chain set");
  });

  it("marks a wrapper outside the removed issuer and chain as unaffected", () => {
    const result = runDrill(
      [item({ chain: "solana", chosenCryptoId: 1 })],
      [asset({ wrappers: [wrapper({ issuerId: 20, chain: "solana" })] })],
      { kind: "chain", id: "ethereum" },
      { fetchedAt: fixtureFetchedAt },
    );

    expect(result.exposures[0].verdict).toBe("unaffected");
    expect(result.after.unaffected).toBe(1);
  });

  it("returns unknown when issuer identity evidence is missing", () => {
    const chosen = wrapper({ cryptoId: 1, issuerId: null });
    const missingIssuerCandidate = wrapper({ cryptoId: 2, issuerId: null });
    const result = runDrill(
      [item({})],
      [asset({ wrappers: [chosen, missingIssuerCandidate] })],
      { kind: "issuer", id: "10" },
      { fetchedAt: fixtureFetchedAt },
    );

    expect(result.exposures[0].verdict).toBe("unknown");
    expect(result.exposures[0].reason).toContain("issuer identity evidence");
  });

  it("does not treat missing chain metadata as outcome-changing evidence during an issuer-only outage", () => {
    const result = runDrill(
      [item({})],
      [asset({ wrappers: [wrapper({ issuerId: 20, chain: null })] })],
      { kind: "issuer", id: "10" },
      { fetchedAt: fixtureFetchedAt },
    );

    expect(result.exposures[0].verdict).toBe("unaffected");
    expect(result.before.unaffected).toBe(1);
    expect(result.before.unknown).toBe(0);
  });

  it.each([
    ["NaN", Number.NaN],
    ["positive Infinity", Number.POSITIVE_INFINITY],
  ])("rejects %s market values instead of treating them as positive", (_label, invalidValue) => {
    for (const patch of [{ price: invalidValue }, { volume24h: invalidValue }]) {
      const chosen = wrapper({ cryptoId: 1, issuerId: 10 });
      const invalidCandidate = wrapper({ cryptoId: 2, issuerId: 20, ...patch });
      const result = runDrill(
        [item({})],
        [asset({ wrappers: [chosen, invalidCandidate] })],
        { kind: "issuer", id: "10" },
        { fetchedAt: fixtureFetchedAt },
      );

      expect(result.exposures[0].verdict).toBe("none");
      expect(result.exposures[0].reason).toMatch(/non-positive|zero token-level/);
    }
  });

  it("reports before and after counts and labels one batch fetch time", () => {
    const result = runDrill(fixtureWatchlist, issuerOutageAssets(), issuerOutageFixture, {
      fetchedAt: fixtureFetchedAt,
    });

    expect(result.before).toEqual({ unaffected: 4, alternative: 0, none: 0, unknown: 0 });
    expect(result.after).toEqual({ unaffected: 1, alternative: 1, none: 1, unknown: 1 });
    expect(new Set(result.exposures.map((exposure) => exposure.evidence.fetchedAt)).size).toBe(1);
    expect(result.fetchedAt).toBe(fixtureFetchedAt);
  });

  it("keeps after counts at the baseline when the outage switch is off", () => {
    const result = runDrill(fixtureWatchlist, issuerOutageAssets(), issuerOutageFixture, {
      active: false,
      fetchedAt: fixtureFetchedAt,
    });

    expect(result.after).toEqual(result.before);
    expect(result.exposures.every((exposure) => exposure.verdict === "unaffected")).toBe(true);
  });

  it("keeps outage-off counts aligned for conflicting chains and outage-specific missing issuer evidence", () => {
    const conflictingChain = runDrill(
      [item({ chain: "base" })],
      [asset({ wrappers: [wrapper({ chain: "ethereum" })] })],
      { kind: "chain", id: "ethereum" },
      { active: false, fetchedAt: fixtureFetchedAt },
    );
    expect(conflictingChain.exposures[0].verdict).toBe("unknown");
    expect(conflictingChain.after).toEqual(conflictingChain.before);

    const missingIssuer = runDrill(
      [item({})],
      [asset({ wrappers: [wrapper({ issuerId: null })] })],
      { kind: "issuer", id: "10" },
      { active: false, fetchedAt: fixtureFetchedAt },
    );
    expect(missingIssuer.exposures[0].verdict).toBe("unaffected");
    expect(missingIssuer.after).toEqual(missingIssuer.before);
  });
});
