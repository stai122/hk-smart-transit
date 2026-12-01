import { connection } from "next/server";

import { parseEtaQuery, queryEta } from "@/lib/api/eta-query";
import { loadTransitCatalog } from "@/lib/data";
import { ctbClient } from "@/lib/transit-apis/ctb";
import { gmbClient } from "@/lib/transit-apis/gmb";
import { kmbLwbClient } from "@/lib/transit-apis/kmb";
import { mtrClient } from "@/lib/transit-apis/mtr";

export async function GET(request: Request) {
  await connection();
  const parsed = parseEtaQuery(new URL(request.url).searchParams);
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400, headers: noStore() });
  }
  const result = await queryEta(parsed.query, {
    now: new Date(),
    catalog: loadTransitCatalog(),
    kmb: kmbLwbClient,
    ctb: ctbClient,
    mtr: mtrClient,
    gmb: gmbClient,
  });
  return Response.json(result.body, { status: result.status, headers: noStore() });
}

function noStore(): HeadersInit {
  return { "cache-control": "no-store" };
}
