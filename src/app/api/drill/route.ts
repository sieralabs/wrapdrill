import { NextResponse } from "next/server";
import { runDrill } from "@/lib/drill";
import { loadMarketData } from "@/lib/cmcData";
import type { Outage, WatchlistItem } from "@/lib/types";

interface DrillRequestBody {
  watchlist?: WatchlistItem[];
  outage?: Outage;
  active?: boolean;
  allowedChains?: string[];
}

function validOutage(outage: Outage | undefined): outage is Outage {
  return Boolean(
    outage &&
      (outage.kind === "issuer" || outage.kind === "chain") &&
      typeof outage.id === "string" &&
      outage.id.trim().length > 0,
  );
}

function validWatchlistItem(item: WatchlistItem): boolean {
  return Boolean(
    item &&
      Number.isInteger(item.rwaId) &&
      Number.isInteger(item.chosenCryptoId) &&
      typeof item.chain === "string" &&
      item.chain.trim().length > 0 &&
      typeof item.held === "boolean",
  );
}

export async function POST(request: Request) {
  let parsedBody: unknown;
  try {
    parsedBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }
  if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }
  const body = parsedBody as DrillRequestBody;

  if (
    !Array.isArray(body.watchlist) ||
    body.watchlist.length < 3 ||
    body.watchlist.length > 5 ||
    !body.watchlist.every(validWatchlistItem)
  ) {
    return NextResponse.json({ error: "Choose between 3 and 5 valid exposures." }, { status: 400 });
  }
  if (!validOutage(body.outage)) {
    return NextResponse.json({ error: "A valid issuer or chain outage is required." }, { status: 400 });
  }
  if (
    body.allowedChains !== undefined &&
    (!Array.isArray(body.allowedChains) ||
      !body.allowedChains.every((chain) => typeof chain === "string" && chain.trim().length > 0))
  ) {
    return NextResponse.json({ error: "Allowed chains must be non-empty strings." }, { status: 400 });
  }

  const market = await loadMarketData();
  const result = runDrill(
    market.assets,
    body.watchlist,
    body.outage,
    body.active !== false,
    Array.isArray(body.allowedChains) && body.allowedChains.length > 0
      ? body.allowedChains
      : ["ethereum", "arbitrum", "base", "polygon", "bsc"],
    market.fetchedAt,
  );

  return NextResponse.json({
    ...result,
    dataMode: market.mode,
    refusals: market.refusals,
    endpointFields: market.fields,
  });
}
