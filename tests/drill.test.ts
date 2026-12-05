import { describe, expect, it } from "vitest";
import { runDrill } from "../src/lib/drill";
import { fixtureAssets, FIXTURE_FETCHED_AT, seededWatchlist } from "../src/lib/fixtures";
import type { RwaAsset, WatchlistItem } from "../src/lib/types";

const broadChains = ["ethereum", "arbitrum", "base", "polygon", "bsc"];

describe("runDrill", () => {
  it("counts all four outcomes for the seeded issuer outage", () => {
    const result = runDrill(
      fixtureAssets,
      seededWatchlist,
      { kind: "issuer", id: "7101" },
      true,
      broadChains,
      FIXTURE_FETCHED_AT,
    );

    expect(result.before).toEqual({ unaffected: 4, alternative: 0, none: 0, unknown: 1 });
    expect(result.after).toEqual({ unaffected: 1, alternative: 2, none: 1, unknown: 1 });
    expect(result.exposures[0].verdict).toBe("none");
    expect(result.exposures.map((exposure) => exposure.verdict)).toEqual([
      "none",
      "unknown",
      "alternative",
      "alternative",
      "unaffected",
    ]);
  });

  it("keeps after counts equal to before counts when the switch is off", () => {
    const result = runDrill(
      fixtureAssets,
      seededWatchlist,
      { kind: "issuer", id: "7101" },
      false,
      broadChains,
      FIXTURE_FETCHED_AT,
    );

    expect(result.after).toEqual(result.before);
  });

  it("uses chain profiles when deciding whether an alternative survives", () => {
    const result = runDrill(
      fixtureAssets,
      seededWatchlist,
      { kind: "chain", id: "arbitrum" },
      true,
      ["ethereum"],
      FIXTURE_FETCHED_AT,
    );
    const byUnderlying = new Map(result.exposures.map((exposure) => [exposure.item.rwaId, exposure]));

    expect(byUnderlying.get(103)?.verdict).toBe("alternative");
    expect(byUnderlying.get(101)?.verdict).toBe("none");
    expect(result.after.alternative).toBe(1);
  });

  it("marks an outage unknown when alternatives cannot be verified", () => {
    const assets: RwaAsset[] = [
      {
        rwaId: 1,
        name: "Example Corp",
        symbol: "EXM",
        assetType: "stock",
        wrappers: [
          { cryptoId: 10, issuerId: 100, issuerName: "Issuer A", contractAddress: "a", chain: "arbitrum", price: 10, volume24h: 1000 },
          { cryptoId: 11, issuerId: 101, issuerName: "Issuer B", contractAddress: null, chain: "ethereum", price: null, volume24h: null },
        ],
      },
    ];
    const watchlist: WatchlistItem[] = [{ rwaId: 1, chosenCryptoId: 10, chain: "arbitrum", held: true }];
    const result = runDrill(assets, watchlist, { kind: "issuer", id: "100" }, true, broadChains, FIXTURE_FETCHED_AT);

    expect(result.after.unknown).toBe(1);
    expect(result.exposures[0].reason).toContain("incomplete");
  });

  it("marks alternatives with unknown networks as unknown rather than none", () => {
    const assets: RwaAsset[] = [
      {
        rwaId: 1,
        name: "Example Corp",
        symbol: "EXM",
        assetType: "stock",
        wrappers: [
          { cryptoId: 10, issuerId: 100, issuerName: "Issuer A", contractAddress: "a", chain: "arbitrum", price: 10, volume24h: 1000 },
          { cryptoId: 11, issuerId: 101, issuerName: "Issuer B", contractAddress: "b", chain: null, price: 11, volume24h: 900 },
        ],
      },
    ];
    const watchlist: WatchlistItem[] = [{ rwaId: 1, chosenCryptoId: 10, chain: "arbitrum", held: true }];
    const result = runDrill(assets, watchlist, { kind: "issuer", id: "100" }, true, broadChains, FIXTURE_FETCHED_AT);

    expect(result.exposures[0].verdict).toBe("unknown");
    expect(result.after.none).toBe(0);
  });

  it("never falls back to ticker identity when the selected wrapper is absent", () => {
    const watchlist: WatchlistItem[] = [{ rwaId: 101, chosenCryptoId: 999999, chain: "arbitrum", held: true }];
    const result = runDrill(fixtureAssets, watchlist, { kind: "issuer", id: "7101" }, true, broadChains, FIXTURE_FETCHED_AT);

    expect(result.after.unknown).toBe(1);
    expect(result.exposures[0].reason).toContain("not inferred from the ticker");
  });
});
