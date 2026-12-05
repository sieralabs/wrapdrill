import { NextResponse } from "next/server";
import { CmcApiError } from "@/lib/cmc/adapter";
import { runDrill } from "@/lib/cmc/rule";
import { loadMarketData } from "@/lib/cmcData";
import type { Outage, WatchlistItem } from "@/lib/types";

const MAX_BODY_BYTES = 10_000;
const MAX_ALLOWED_CHAINS = 32;
const MAX_CHAIN_LENGTH = 64;
const MAX_OUTAGE_ID_LENGTH = 128;
const DEFAULT_ALLOWED_CHAINS = ["ethereum", "arbitrum", "base", "polygon", "bnb", "bsc", "solana", "hyperliquid"];

interface DrillRequestBody {
  watchlist?: WatchlistItem[];
  outage?: Outage;
  active?: boolean;
  allowedChains?: string[];
}

class PayloadTooLargeError extends Error {}

async function readBoundedJson(request: Request): Promise<unknown> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) throw new PayloadTooLargeError();
  if (!request.body) throw new SyntaxError("Empty request body.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new PayloadTooLargeError();
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  chunks.forEach((chunk) => {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  });
  return JSON.parse(new TextDecoder().decode(bytes));
}

function validOutage(outage: Outage | undefined): outage is Outage {
  return Boolean(
    outage &&
      (outage.kind === "issuer" || outage.kind === "chain") &&
      typeof outage.id === "string" &&
      outage.id.trim().length > 0 &&
      outage.id.trim().length <= MAX_OUTAGE_ID_LENGTH,
  );
}

function validWatchlistItem(item: WatchlistItem): boolean {
  return Boolean(
    item &&
      Number.isInteger(item.rwaId) &&
      Number.isInteger(item.chosenCryptoId) &&
      typeof item.chain === "string" &&
      item.chain.trim().length > 0 &&
      item.chain.trim().length <= MAX_CHAIN_LENGTH &&
      typeof item.held === "boolean",
  );
}

export async function POST(request: Request) {
  let parsedBody: unknown;
  try {
    parsedBody = await readBoundedJson(request);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return NextResponse.json({ error: "Drill request body is too large." }, { status: 413 });
    }
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }
  if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }
  const body = parsedBody as DrillRequestBody;
  const watchlistInput = body.watchlist;
  const outageInput = body.outage;

  if (
    !Array.isArray(watchlistInput) ||
    watchlistInput.length < 3 ||
    watchlistInput.length > 5 ||
    !watchlistInput.every(validWatchlistItem)
  ) {
    return NextResponse.json({ error: "Choose between 3 and 5 valid exposures." }, { status: 400 });
  }
  if (!validOutage(outageInput)) {
    return NextResponse.json({ error: "A valid issuer or chain outage is required." }, { status: 400 });
  }
  if (
    body.allowedChains !== undefined &&
    (!Array.isArray(body.allowedChains) ||
      body.allowedChains.length === 0 ||
      body.allowedChains.length > MAX_ALLOWED_CHAINS ||
      !body.allowedChains.every(
        (chain) => typeof chain === "string" && chain.trim().length > 0 && chain.trim().length <= MAX_CHAIN_LENGTH,
      ))
  ) {
    return NextResponse.json({ error: "Allowed chains must be a bounded list of non-empty strings." }, { status: 400 });
  }

  const watchlist: WatchlistItem[] = watchlistInput.map((item) => ({
    rwaId: item.rwaId,
    chosenCryptoId: item.chosenCryptoId,
    chain: item.chain.trim(),
    held: item.held,
  }));
  const outage: Outage = { kind: outageInput.kind, id: outageInput.id.trim() };
  const allowedChains = body.allowedChains?.map((chain) => chain.trim()) ?? DEFAULT_ALLOWED_CHAINS;

  try {
    const market = await loadMarketData();
    const result = runDrill(watchlist, market.assets, outage, {
      active: body.active !== false,
      allowedChains,
      fetchedAt: market.fetchedAt,
    });

    return NextResponse.json(
      {
        ...result,
        dataMode: market.mode,
        refusals: market.refusals,
        endpointFields: market.fields,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof CmcApiError) {
      const status = error.refusal.status === 0 && error.refusal.message.includes("CMC_API_KEY") ? 503 : 502;
      return NextResponse.json({ error: error.message, refusal: error.refusal }, { status });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Live CoinMarketCap evidence could not be loaded." },
      { status: 502 },
    );
  }
}
