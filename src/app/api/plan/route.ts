import { connection } from "next/server";

import { parsePlanQuery, queryPlan } from "@/lib/api/plan-query";
import { loadTransitCatalog, mtrNetworkCatalog } from "@/lib/data";
import { createDemoClients } from "@/lib/data/demo-clients";
import { ctbClient, gmbClient, kmbLwbClient, mtrClient } from "@/lib/transit-apis";

export async function GET(request: Request) {
  await connection();
  const now = new Date();
  const parsed = parsePlanQuery(new URL(request.url).searchParams, now);
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400, headers: noStore() });
  }
  const catalog = loadTransitCatalog();
  const live = { kmb: kmbLwbClient, ctb: ctbClient, mtr: mtrClient, gmb: gmbClient };
  const demoIndex = catalog?.index.source === "demo";
  let result = await queryPlan(parsed.query, {
    now,
    catalog,
    ...live,
    etaSource: "live",
    mtrNetwork: demoIndex ? mtrNetworkCatalog() : null,
  });
  if (
    demoIndex &&
    result.status === 200 &&
    "journeys" in result.body &&
    result.body.journeys.length === 0 &&
    result.body.errors.length > 0
  ) {
    result = await queryPlan(parsed.query, {
      now,
      catalog,
      ...createDemoClients(now),
      etaSource: "sample",
      mtrNetwork: null,
    });
  }
  return Response.json(result.body, { status: result.status, headers: noStore() });
}

function noStore(): HeadersInit {
  return { "cache-control": "no-store" };
}
