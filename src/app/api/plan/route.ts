import { connection } from "next/server";

import { parsePlanQuery, planDepsFromDisk, queryPlan } from "@/lib/api/plan-query";
import { ctbClient } from "@/lib/transit-apis/ctb";
import { gmbClient } from "@/lib/transit-apis/gmb";
import { kmbLwbClient } from "@/lib/transit-apis/kmb";
import { mtrClient } from "@/lib/transit-apis/mtr";

export async function GET(request: Request) {
  await connection();
  const now = new Date();
  const parsed = parsePlanQuery(new URL(request.url).searchParams, now);
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400, headers: noStore() });
  }
  const result = await queryPlan(
    parsed.query,
    planDepsFromDisk(now, {
      kmb: kmbLwbClient,
      ctb: ctbClient,
      mtr: mtrClient,
      gmb: gmbClient,
    }),
  );
  return Response.json(result.body, { status: result.status, headers: noStore() });
}

function noStore(): HeadersInit {
  return { "cache-control": "no-store" };
}
