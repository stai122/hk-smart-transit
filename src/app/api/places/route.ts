import { connection } from "next/server";

import { parsePlaceQuery, queryPlaces } from "@/lib/api/places-query";

export async function GET(request: Request) {
  await connection();
  const parsed = parsePlaceQuery(new URL(request.url).searchParams);
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400, headers: noStore() });
  }
  const result = await queryPlaces(parsed.q);
  return Response.json(result.body, { status: result.status, headers: noStore() });
}

function noStore(): HeadersInit {
  return { "cache-control": "no-store" };
}
