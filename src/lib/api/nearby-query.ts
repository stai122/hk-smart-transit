import type { TransitCatalog } from "@/lib/data";
import { haversineMeters, HaversineWalkTimeProvider } from "@/lib/maps";
import {
  ctbDepartures,
  gmbDepartures,
  kmbDepartures,
  mtrDepartures,
} from "@/lib/transit-apis/departures";
import type {
  GeoPoint,
  LocalizedText,
  NearbyApiResponse,
  NearbyStop,
  Operator,
  OperatorError,
  RealtimeDeparture,
} from "@/lib/types";
import { formatHongKongIso, HK_TIMEZONE } from "@/lib/types";

import type { EtaDeps } from "./eta-query";
import { errorMessage, INDEX_NOT_READY } from "./messages";

const MAX_RADIUS_M = 1200;
const MAX_LIMIT = 25;
const MAX_CTB_ROUTES = 4;

export interface NearbyQuery {
  origin: GeoPoint;
  radiusM: number;
  limit: number;
  operators: Operator[] | null;
}

export function parseNearbyQuery(
  params: URLSearchParams,
): { query: NearbyQuery } | { error: string } {
  const latRaw = params.get("lat");
  const lngRaw = params.get("lng");
  if (latRaw === null || lngRaw === null) {
    return { error: "lat and lng are required numbers." };
  }
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { error: "lat and lng are required numbers." };
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { error: "lat or lng is out of range." };
  }
  const radiusRaw = params.get("radiusM");
  const radiusM = radiusRaw === null ? 400 : Number(radiusRaw);
  if (!Number.isFinite(radiusM) || radiusM <= 0 || radiusM > MAX_RADIUS_M) {
    return { error: `radiusM must be between 1 and ${MAX_RADIUS_M}.` };
  }
  const limitRaw = params.get("limit");
  const limit = limitRaw === null ? 12 : Number(limitRaw);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return { error: `limit must be an integer from 1 to ${MAX_LIMIT}.` };
  }
  const operatorsRaw = params.get("operators");
  let operators: Operator[] | null = null;
  if (operatorsRaw) {
    const values = operatorsRaw.split(",").map((value) => value.trim().toUpperCase());
    const allowed = new Set(["KMB", "LWB", "CTB", "MTR", "GMB"]);
    if (values.some((value) => !allowed.has(value))) {
      return { error: "operators must be a comma-separated list of KMB, LWB, CTB, MTR, GMB." };
    }
    operators = values as Operator[];
  }
  return { query: { origin: { lat, lng }, radiusM, limit, operators } };
}

interface Candidate {
  operator: Operator;
  stopId: string;
  name: LocalizedText;
  location: GeoPoint;
  distanceM: number;
}

function wants(query: NearbyQuery, operator: Operator): boolean {
  if (!query.operators) {
    return true;
  }
  if (operator === "KMB" || operator === "LWB") {
    return query.operators.includes("KMB") || query.operators.includes("LWB");
  }
  return query.operators.includes(operator);
}

function collectStops(catalog: TransitCatalog, query: NearbyQuery): Candidate[] {
  const found: Candidate[] = [];
  const push = (operator: Operator, stopId: string, name: LocalizedText, lat: number | null, lng: number | null) => {
    if (!wants(query, operator) || lat === null || lng === null) {
      return;
    }
    const distanceM = haversineMeters(query.origin, { lat, lng });
    if (distanceM <= query.radiusM) {
      found.push({
        operator,
        stopId,
        name,
        location: { lat, lng },
        distanceM,
      });
    }
  };
  for (const stop of catalog.index.kmb.stops) {
    push("KMB", stop.id, stop.name, stop.lat, stop.lng);
  }
  for (const stop of catalog.index.ctb.stops) {
    push("CTB", stop.id, stop.name, stop.lat, stop.lng);
  }
  for (const stop of catalog.index.gmb.stops) {
    push("GMB", stop.id, stop.name, stop.lat, stop.lng);
  }
  for (const station of catalog.index.mtr.stations) {
    push("MTR", station.code, station.name, station.lat, station.lng);
  }
  found.sort((a, b) => a.distanceM - b.distanceM);
  return found.slice(0, query.limit);
}

export async function queryNearby(
  query: NearbyQuery,
  deps: EtaDeps & { etaSource?: "live" | "sample" },
): Promise<{ status: number; body: NearbyApiResponse | { error: string } }> {
  if (!deps.catalog) {
    return {
      status: 503,
      body: {
        error: INDEX_NOT_READY,
      },
    };
  }
  const catalog = deps.catalog;
  const walk = new HaversineWalkTimeProvider();
  const errors: OperatorError[] = [];
  const candidates = collectStops(catalog, query);
  const stops: NearbyStop[] = await Promise.all(
    candidates.map(async (candidate) => {
      const estimate = await walk.estimate({
        from: query.origin,
        to: candidate.location,
        enterMtrStation: candidate.operator === "MTR",
      });
      const departures = await departuresFor(candidate, catalog, deps, errors);
      return {
        operator: candidate.operator,
        stopId: candidate.stopId,
        name: candidate.name,
        location: candidate.location,
        distanceM: candidate.distanceM,
        walkToStopMin: estimate.walkToStopMin,
        departures,
      };
    }),
  );
  return {
    status: 200,
    body: {
      timezone: HK_TIMEZONE,
      generatedAt: formatHongKongIso(deps.now),
      origin: query.origin,
      radiusM: query.radiusM,
      indexGeneratedAt: catalog.index.generatedAt,
      sample: catalog.index.source === "demo" && deps.etaSource !== "live",
      live: deps.etaSource === "live" ? true : undefined,
      stops,
      errors,
    },
  };
}

async function departuresFor(
  candidate: Candidate,
  catalog: TransitCatalog,
  deps: EtaDeps,
  errors: OperatorError[],
): Promise<RealtimeDeparture[]> {
  try {
    if (candidate.operator === "KMB") {
      const payload = await deps.kmb.getStopEta(candidate.stopId);
      return kmbDepartures(payload.data ?? [], candidate.stopId, deps.now, false).map(
        (departure) => ({
          ...departure,
          jointRoute:
            departure.route.operator !== "MTR" &&
            departure.route.operator !== "GMB" &&
            catalog.jointRouteNumbers.has(departure.route.route),
        }),
      );
    }
    if (candidate.operator === "CTB") {
      const routes = [
        ...new Set((catalog.ctbAtStop.get(candidate.stopId) ?? []).map((visit) => visit.route)),
      ].slice(0, MAX_CTB_ROUTES);
      const batches = await Promise.all(
        routes.map(async (route) => {
          const payload = await deps.ctb.getRouteStopEta(candidate.stopId, route);
          return ctbDepartures(
            payload.data ?? [],
            deps.now,
            catalog.jointRouteNumbers.has(route),
          );
        }),
      );
      return batches.flat();
    }
    if (candidate.operator === "GMB") {
      const payload = await deps.gmb.getStopEta(Number(candidate.stopId));
      const rows: RealtimeDeparture[] = [];
      for (const entry of payload.data ?? []) {
        const known = catalog.gmbById.get(entry.route_id);
        if (!known) {
          continue;
        }
        const direction = known.directions.find((item) => item.routeSeq === entry.route_seq);
        rows.push(
          ...gmbDepartures({
            etas: entry.eta,
            stopId: candidate.stopId,
            stopSeq: entry.stop_seq,
            routeId: entry.route_id,
            routeSeq: entry.route_seq,
            region: known.region,
            routeCode: known.routeCode,
            now: deps.now,
            observedAt: payload.generated_timestamp ?? deps.now.toISOString(),
          }).map((row) =>
            row.destination.tc || !direction
              ? row
              : { ...row, destination: direction.destination },
          ),
        );
      }
      return rows;
    }
    const station = catalog.mtrStations.get(candidate.stopId);
    const lines = station?.lines ?? [];
    const batches = await Promise.all(
      lines.map(async (line) => {
        const payload = await deps.mtr.getSchedule({
          line,
          sta: candidate.stopId,
          lang: "EN",
        });
        return mtrDepartures(payload, line, candidate.stopId).departures.map((row) => {
          const code = row.mtr?.dest || row.destination.tc;
          const station = catalog.mtrStations.get(code);
          return station ? { ...row, destination: station.name } : row;
        });
      }),
    );
    return batches.flat();
  } catch (error) {
    errors.push({
      operator: candidate.operator,
      message: `${candidate.stopId}: ${errorMessage(error)}`,
    });
    return [];
  }
}
