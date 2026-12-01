import { connection } from "next/server";

import { parsePlanQuery, queryPlan } from "@/lib/api/plan-query";
import { loadTransitCatalog } from "@/lib/data";
import { operatorsFor } from "@/lib/data/demo-clients";

export async function GET(request: Request) {
  await connection();
  const now = new Date();
  const parsed = parsePlanQuery(new URL(request.url).searchParams, now);
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400, headers: noStore() });
  }
  const catalog = loadTransitCatalog();
  const result = await queryPlan(parsed.query, {
    now,
    catalog,
    ...operatorsFor(catalog, now),
  });
  return Response.json(result.body, { status: result.status, headers: noStore() });
}

function noStore(): HeadersInit {
  return { "cache-control": "no-store" };
}
