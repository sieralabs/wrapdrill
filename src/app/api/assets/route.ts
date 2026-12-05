import { NextResponse } from "next/server";
import { CmcApiError } from "@/lib/cmc/adapter";
import { loadMarketData } from "@/lib/cmcData";

export const dynamic = "force-dynamic";

function errorResponse(error: unknown) {
  if (error instanceof CmcApiError) {
    const status = error.refusal.status === 0 && error.refusal.message.includes("CMC_API_KEY") ? 503 : 502;
    return NextResponse.json({ error: error.message, refusal: error.refusal }, { status });
  }
  return NextResponse.json(
    { error: error instanceof Error ? error.message : "Live CoinMarketCap evidence could not be loaded." },
    { status: 502 },
  );
}

export async function GET() {
  try {
    const market = await loadMarketData();
    return NextResponse.json(
      {
        assets: market.assets,
        fetchedAt: market.fetchedAt,
        dataMode: market.mode,
        refusals: market.refusals,
        endpointFields: market.fields,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
