import { connection } from "next/server";

import { parseNearbyQuery, queryNearby } from "@/lib/api/nearby-query";
import { loadTransitCatalog } from "@/lib/data";
import { ctbClient, gmbClient, kmbLwbClient, mtrClient } from "@/lib/transit-apis";

export async function GET(request: Request) {
  await connection();
  const parsed = parseNearbyQuery(new URL(request.url).searchParams);
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400, headers: noStore() });
  }
  const now = new Date();
  const catalog = loadTransitCatalog();
  const result = await queryNearby(parsed.query, {
    now,
    catalog,
    kmb: kmbLwbClient,
    ctb: ctbClient,
    mtr: mtrClient,
    gmb: gmbClient,
    etaSource: "live",
  });
  return Response.json(result.body, { status: result.status, headers: noStore() });
}

function noStore(): HeadersInit {
  return { "cache-control": "no-store" };
}
