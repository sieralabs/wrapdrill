import { describe, expect, it } from "vitest";
import { POST } from "../src/app/api/drill/route";
import { seededWatchlist } from "../src/lib/fixtures";

function validPayload() {
  return {
    watchlist: seededWatchlist,
    outage: { kind: "issuer", id: "7101" },
    active: true,
    allowedChains: ["ethereum", "arbitrum", "base", "polygon", "bsc"],
  };
}

function requestFor(body: unknown) {
  return new Request("http://localhost/api/drill", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("drill API validation", () => {
  it("rejects a null JSON body", async () => {
    const response = await POST(requestFor(null));

    expect(response.status).toBe(400);
  });

  it("rejects non-string allowed-chain entries", async () => {
    const response = await POST(requestFor({ ...validPayload(), allowedChains: [123] }));

    expect(response.status).toBe(400);
  });

  it("rejects more chains than the bounded drill needs", async () => {
    const response = await POST(requestFor({ ...validPayload(), allowedChains: Array.from({ length: 33 }, (_, index) => `chain-${index}`) }));

    expect(response.status).toBe(400);
  });

  it("rejects oversized request bodies", async () => {
    const response = await POST(requestFor({ ...validPayload(), padding: "x".repeat(10_001) }));

    expect(response.status).toBe(413);
  });

  it("does not echo extra input fields in drill results", async () => {
    const payload = validPayload();
    const response = await POST(
      requestFor({
        ...payload,
        outage: { ...payload.outage, unexpectedOutageField: "omit" },
        watchlist: payload.watchlist.map((item) => ({ ...item, unexpectedItemField: "omit" })),
      }),
    );

    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.outage.unexpectedOutageField).toBeUndefined();
    expect(result.exposures[0].item.unexpectedItemField).toBeUndefined();
  });
});
