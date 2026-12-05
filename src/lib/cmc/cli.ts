import type { DrillResult, WatchlistItem } from "../types";
import {
  CmcApiError,
  fetchAssetsWithEvidence,
  fetchStockMap,
  type CmcAdapterOptions,
} from "./adapter";
import { fixtureCases, fixtureFetchedAt, fixtureWatchlist } from "./fixtures";
import { runDrill } from "./rule";

interface FixtureCaseOutput {
  label: string;
  result: DrillResult;
  expectedVerdicts: readonly string[];
  matchesExpectedVerdicts: boolean;
}

function runFixtureCases(): Record<string, FixtureCaseOutput> {
  return Object.fromEntries(
    Object.entries(fixtureCases).map(([key, fixtureCase]) => {
      const result = runDrill(fixtureWatchlist, fixtureCase.assets(), fixtureCase.outage, {
        fetchedAt: fixtureFetchedAt,
      });
      const verdicts = result.exposures.map((exposure) => exposure.verdict);
      return [
        key,
        {
          label: fixtureCase.label,
          result,
          expectedVerdicts: fixtureCase.expectedVerdicts,
          matchesExpectedVerdicts:
            JSON.stringify(verdicts) === JSON.stringify(fixtureCase.expectedVerdicts),
        },
      ];
    }),
  );
}

async function runLiveCase(options: CmcAdapterOptions): Promise<DrillResult> {
  const preferredSymbols = new Set(["NVDA", "AAPL", "TSLA", "MSFT"]);
  const selected = await fetchStockMap(options, { symbols: [...preferredSymbols] });
  const fallback = (await fetchStockMap(options, { limit: 250 })).filter(
    (asset) => asset.hasTokens && !preferredSymbols.has(asset.symbol),
  );
  const rwas = [...selected, ...fallback].slice(0, 10);
  if (rwas.length < 3) throw new Error("live map returned fewer than three stock RWAs");

  const quotes = await fetchAssetsWithEvidence(
    rwas.map((asset) => asset.rwaId),
    options,
  );
  const watchlist: WatchlistItem[] = quotes.assets
    .filter((asset) => asset.wrappers.length > 0)
    .slice(0, 4)
    .map((asset) => {
      const wrapper = asset.wrappers[0];
      return {
        rwaId: asset.rwaId,
        chosenCryptoId: wrapper.cryptoId,
        chain: wrapper.chain ?? "unknown",
        held: true,
      };
    });

  if (watchlist.length < 3) throw new Error("live quotes returned fewer than three stock RWAs with token wrappers");
  const outageWrapper = watchlist
    .map((entry) =>
      quotes.assets
        .find((asset) => asset.rwaId === entry.rwaId)
        ?.wrappers.find((wrapper) => wrapper.cryptoId === entry.chosenCryptoId),
    )
    .find((wrapper) => wrapper?.issuerId !== null && wrapper?.issuerId !== undefined);
  if (!outageWrapper) throw new Error("live quotes returned no chosen wrapper with issuer identity evidence");
  return runDrill(watchlist, quotes.assets, {
    kind: "issuer",
    id: String(outageWrapper.issuerId),
  }, {
    fetchedAt: quotes.fetchedAt,
  });
}

async function main(): Promise<void> {
  const fixtures = runFixtureCases();
  const output: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    fetchTimeMeaning:
      "fetchedAt is the time the CMC evidence batch was fetched; it is not per-wrapper freshness",
    fixtures,
    live: null,
    liveRefusal: null,
  };

  if (process.env.CMC_API_KEY) {
    try {
      output.live = await runLiveCase({});
    } catch (error) {
      output.liveRefusal =
        error instanceof CmcApiError
          ? error.refusal
          : { endpoint: "live drill", status: 0, message: error instanceof Error ? error.message : "unknown error" };
    }
  } else {
    output.liveRefusal = {
      endpoint: "live drill",
      status: 0,
      message: "CMC_API_KEY is not set; fixture evidence only",
    };
  }

  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);

  const fixtureMismatch = Object.values(fixtures).some((fixtureCase) => !fixtureCase.matchesExpectedVerdicts);
  if (fixtureMismatch) process.exitCode = 1;
  if (process.env.CMC_API_KEY && output.liveRefusal) process.exitCode = 2;
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "unknown CLI failure";
  process.stderr.write(`WrapDrill CLI failed: ${message}\n`);
  process.exitCode = 1;
});
