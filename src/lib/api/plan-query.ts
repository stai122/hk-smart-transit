import { surfaceCatalog, type TransitCatalog } from "@/lib/data";
import { planCatchableJourneys, type PlanDeps } from "@/services/routing";
import type { GeoPoint, PlanApiResponse, PlannedJourney } from "@/lib/types";
import { formatHongKongIso, HK_TIMEZONE } from "@/lib/types";

import { INDEX_NOT_READY } from "./messages";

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

export interface PlanQueryDeps extends Omit<PlanDeps, "limit" | "catalog"> {
  catalog: PlanDeps["catalog"] | null;
  /**
   * Heavy-rail network used for a live plan when the local index is only
   * the Central–Admiralty sample. Ignored for a synced index and for sample ETAs.
   */
  mtrNetwork?: TransitCatalog | null;
  /** Live operator ETAs, or the committed sample departures. */
  etaSource?: "live" | "sample";
}

function byArrival(left: PlannedJourney, right: PlannedJourney): number {
  const time = left.journey.totalJourneyMin - right.journey.totalJourneyMin;
  if (time !== 0) {
    return time;
  }
  const walk = left.journey.walkToStopMin - right.journey.walkToStopMin;
  if (walk !== 0) {
    return walk;
  }
  return left.journey.id.localeCompare(right.journey.id);
}

function rankJourneys(journeys: readonly PlannedJourney[], limit: number): PlannedJourney[] {
  const seen = new Set<string>();
  const unique = journeys.filter((item) => {
    if (seen.has(item.journey.id)) {
      return false;
    }
    seen.add(item.journey.id);
    return true;
  });
  return unique
    .slice()
    .sort(byArrival)
    .slice(0, Math.max(1, limit))
    .map((item, index) => ({
      ...item,
      journey: { ...item.journey, rank: index + 1 },
    }));
}

export async function queryPlan(
  query: PlanQuery,
  deps: PlanQueryDeps,
): Promise<{ status: number; body: PlanApiResponse | { error: string } }> {
  const catalog = deps.catalog;
  if (!catalog) {
    return {
      status: 503,
      body: { error: INDEX_NOT_READY },
    };
  }
  const departAt = new Date(query.departAt);
  const etaSource = deps.etaSource ?? (catalog.index.source === "demo" ? "sample" : "live");
  const useNetwork =
    etaSource === "live" && catalog.index.source === "demo" && deps.mtrNetwork != null;
  const request = {
    origin: query.origin,
    destination: query.destination,
    departAt: query.departAt,
  };
  const surface = useNetwork ? surfaceCatalog(catalog) : catalog;
  const primary = await planCatchableJourneys(request, {
    ...deps,
    catalog: surface,
    limit: query.limit,
  });
  const network = useNetwork
    ? await planCatchableJourneys(request, {
        ...deps,
        catalog: deps.mtrNetwork as TransitCatalog,
        limit: query.limit,
      })
    : null;
  const surfaceSearched =
    primary.journeys.length > 0 ||
    primary.omitted.miss > 0 ||
    primary.omitted.noRealtime > 0 ||
    primary.errors.length > 0;
  return {
    status: 200,
    body: {
      timezone: HK_TIMEZONE,
      generatedAt: formatHongKongIso(deps.now),
      departAt: formatHongKongIso(departAt),
      origin: query.origin,
      destination: query.destination,
      indexGeneratedAt: catalog.index.generatedAt,
      sample: etaSource === "sample",
      live: etaSource === "live",
      surface:
        catalog.index.source !== "demo" ? "full" : surfaceSearched ? "sample-corridor" : "none",
      walkOnlyMin: primary.walkOnlyMin,
      journeys: rankJourneys([...(network?.journeys ?? []), ...primary.journeys], query.limit),
      omitted: {
        miss: primary.omitted.miss + (network?.omitted.miss ?? 0),
        noRealtime: primary.omitted.noRealtime + (network?.omitted.noRealtime ?? 0),
      },
      errors: [...primary.errors, ...(network?.errors ?? [])],
    },
  };
}
