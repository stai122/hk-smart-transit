import { connection } from "next/server";

import { parseEtaQuery, queryEta } from "@/lib/api/eta-query";
import { loadTransitCatalog } from "@/lib/data";
import { operatorsFor } from "@/lib/data/demo-clients";

export async function GET(request: Request) {
  await connection();
  const parsed = parseEtaQuery(new URL(request.url).searchParams);
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400, headers: noStore() });
  }
  const now = new Date();
  const catalog = loadTransitCatalog();
  const result = await queryEta(parsed.query, {
    now,
    catalog,
    ...operatorsFor(catalog, now),
  });
  return Response.json(result.body, { status: result.status, headers: noStore() });
}

function noStore(): HeadersInit {
  return { "cache-control": "no-store" };
}
