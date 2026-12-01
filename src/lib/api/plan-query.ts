import { loadTransitCatalog } from "@/lib/data";
import { planCatchableJourneys, type PlanDeps } from "@/services/routing";
import type { GeoPoint, PlanApiResponse } from "@/lib/types";
import { formatHongKongIso, HK_TIMEZONE } from "@/lib/types";

const MAX_LIMIT = 8;

export interface PlanQuery {
  origin: GeoPoint;
  destination: GeoPoint;
  departAt: string;
  limit: number;
}

function parseCoord(raw: string | null, name: string): number | string {
  if (raw === null || raw.trim() === "") {
    return `${name} is required.`;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return `${name} must be a number.`;
  }
  return value;
}

export function parsePlanQuery(
  params: URLSearchParams,
  now = new Date(),
): { query: PlanQuery } | { error: string } {
  const originLat = parseCoord(params.get("originLat"), "originLat");
  const originLng = parseCoord(params.get("originLng"), "originLng");
  const destLat = parseCoord(params.get("destLat"), "destLat");
  const destLng = parseCoord(params.get("destLng"), "destLng");
  for (const value of [originLat, originLng, destLat, destLng]) {
    if (typeof value === "string") {
      return { error: value };
    }
  }
  if (
    typeof originLat !== "number" ||
    typeof originLng !== "number" ||
    typeof destLat !== "number" ||
    typeof destLng !== "number"
  ) {
    return { error: "originLat, originLng, destLat, and destLng are required numbers." };
  }
  if (originLat < -90 || originLat > 90 || destLat < -90 || destLat > 90) {
    return { error: "latitude is out of range." };
  }
  if (originLng < -180 || originLng > 180 || destLng < -180 || destLng > 180) {
    return { error: "longitude is out of range." };
  }
  const departRaw = params.get("departAt");
  const departAt = departRaw ? new Date(departRaw) : now;
  if (Number.isNaN(departAt.getTime())) {
    return { error: "departAt must be an ISO 8601 timestamp." };
  }
  const limitRaw = params.get("limit");
  const limit = limitRaw === null ? 5 : Number(limitRaw);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return { error: `limit must be an integer from 1 to ${MAX_LIMIT}.` };
  }
  return {
    query: {
      origin: { lat: originLat, lng: originLng },
      destination: { lat: destLat, lng: destLng },
      departAt: departAt.toISOString(),
      limit,
    },
  };
}

export async function queryPlan(
  query: PlanQuery,
  deps: Omit<PlanDeps, "limit" | "catalog"> & { catalog: PlanDeps["catalog"] | null },
): Promise<{ status: number; body: PlanApiResponse | { error: string } }> {
  const catalog = deps.catalog;
  if (!catalog) {
    return {
      status: 503,
      body: { error: "Local transit index is missing. Run npm run sync." },
    };
  }
  const departAt = new Date(query.departAt);
  const result = await planCatchableJourneys(
    {
      origin: query.origin,
      destination: query.destination,
      departAt: query.departAt,
    },
    { ...deps, catalog, limit: query.limit },
  );
  return {
    status: 200,
    body: {
      timezone: HK_TIMEZONE,
      generatedAt: formatHongKongIso(deps.now),
      departAt: formatHongKongIso(departAt),
      origin: query.origin,
      destination: query.destination,
      indexGeneratedAt: catalog.index.generatedAt,
      walkOnlyMin: result.walkOnlyMin,
      journeys: result.journeys,
      omitted: result.omitted,
      errors: result.errors,
    },
  };
}

/** Used by the route handler. Tests call {@link queryPlan} with a fixture catalog. */
export function planDepsFromDisk(
  now: Date,
  clients: Omit<PlanDeps, "now" | "catalog" | "limit">,
): Omit<PlanDeps, "limit" | "catalog"> & { catalog: PlanDeps["catalog"] | null } {
  return {
    now,
    catalog: loadTransitCatalog(),
    ...clients,
  };
}
