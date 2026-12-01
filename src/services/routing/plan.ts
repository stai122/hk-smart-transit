import type { TransitCatalog } from "@/lib/data";
import { estimateWalk } from "@/lib/maps";
import type { CtbClient } from "@/lib/transit-apis/ctb";
import {
  ctbDepartures,
  gmbDepartures,
  kmbDepartures,
  mtrDepartures,
} from "@/lib/transit-apis/departures";
import type { GmbClient } from "@/lib/transit-apis/gmb";
import type { KmbLwbClient } from "@/lib/transit-apis/kmb";
import type { MtrClient } from "@/lib/transit-apis/mtr";
import { errorMessage } from "@/lib/api/messages";
import {
  assembleCatchableJourney,
  assessCatchability,
  routeIdentityKey,
} from "@/lib/types";
import type {
  CatchableLegDraft,
  GeoPoint,
  JourneyPlanRequest,
  LocalizedText,
  MtrLegInfo,
  Operator,
  OperatorError,
  PlanLegGeometry,
  PlanOmitted,
  PlanRouteStop,
  PlanStopRole,
  PlannedJourney,
  RealtimeDeparture,
} from "@/lib/types";

import {
  searchCandidates,
  type IndexedRouteStop,
  type JourneyCandidate,
  type MtrCandidate,
  type MtrRide,
  type SurfaceCandidate,
} from "./candidates";

export interface PlanDeps {
  now: Date;
  catalog: TransitCatalog;
  kmb: KmbLwbClient;
  ctb: CtbClient;
  mtr: MtrClient;
  gmb: GmbClient;
  /** How many ranked journeys to return. Defaults to 5. */
  limit?: number;
}

export interface PlanEngineResult {
  journeys: PlannedJourney[];
  omitted: PlanOmitted;
  errors: OperatorError[];
  walkOnlyMin: number;
}

const GMB_FULL =
  /(?:^|[^a-z])full(?:[^a-z]|$)|no seat|滿座|客滿|滿員|座位已滿/i;

/** True when green-minibus ETA remarks say the vehicle is full. */
export function gmbFeedIndicatesFull(remarks: LocalizedText | null): boolean {
  if (!remarks) {
    return false;
  }
  return GMB_FULL.test(`${remarks.en}\n${remarks.tc}\n${remarks.sc}`);
}

function journeyEta(
  feedMin: number | null,
  now: Date,
  departAt: Date,
): number | null {
  if (feedMin === null || !Number.isFinite(feedMin)) {
    return null;
  }
  return feedMin - (departAt.getTime() - now.getTime()) / 60_000;
}

function hasText(text: LocalizedText): boolean {
  return Boolean(text.en || text.tc || text.sc);
}

function headsign(departure: RealtimeDeparture, fallback: LocalizedText): LocalizedText {
  return hasText(departure.destination) ? departure.destination : fallback;
}

interface Picked {
  departure: RealtimeDeparture;
  etaMin: number;
}

function pickDeparture(
  rows: readonly RealtimeDeparture[],
  earliestMin: number,
  now: Date,
  departAt: Date,
  accept: (row: RealtimeDeparture) => boolean,
): Picked | "miss" | "no-realtime" {
  let sawTimed = false;
  const ranked = rows.filter(accept).slice().sort((a, b) => {
    const left = a.etaMin ?? Number.POSITIVE_INFINITY;
    const right = b.etaMin ?? Number.POSITIVE_INFINITY;
    return left - right || a.seq - b.seq;
  });
  for (const row of ranked) {
    const etaMin = journeyEta(row.etaMin, now, departAt);
    if (etaMin === null) {
      continue;
    }
    sawTimed = true;
    const catchability = assessCatchability(earliestMin, etaMin);
    if (catchability === "catchable" || catchability === "hurry") {
      return { departure: row, etaMin };
    }
  }
  return sawTimed ? "miss" : "no-realtime";
}

function mtrInfo(departure: RealtimeDeparture): MtrLegInfo | null {
  if (!departure.mtr) {
    return null;
  }
  return {
    isDelay: departure.mtr.isDelay,
    serviceStatus: departure.mtr.serviceStatus,
    plat: departure.mtr.plat,
    dest: departure.mtr.dest,
    ttnt: departure.mtr.ttnt,
  };
}

function classifyTrain(ride: MtrRide, departure: RealtimeDeparture): "ok" | "short" | "no" {
  if (departure.operator !== "MTR" || departure.route.operator !== "MTR") {
    return "no";
  }
  if (departure.route.line !== ride.line || departure.route.direction !== ride.apiDirection) {
    return "no";
  }
  if (departure.mtr?.valid === false) {
    return "no";
  }
  const dest = departure.mtr?.dest ?? "";
  const destIndex = ride.stations.indexOf(dest);
  const alightIndex = ride.stations.indexOf(ride.alight.stopId);
  if (destIndex !== -1 && alightIndex !== -1 && destIndex < alightIndex) {
    return "short";
  }
  return "ok";
}

function roleFor(stopId: string, boardStopId: string, alightStopId: string, seenBoard: boolean, seenAlight: boolean): PlanStopRole {
  if (!seenBoard && stopId === boardStopId) {
    return "board";
  }
  if (!seenAlight && stopId === alightStopId) {
    return "alight";
  }
  if (!seenBoard) {
    return "earlier";
  }
  if (!seenAlight) {
    return "via";
  }
  return "later";
}

function routeStops(
  boardStopId: string,
  alightStopId: string,
  boardName: LocalizedText,
  alightName: LocalizedText,
  board: GeoPoint,
  alight: GeoPoint,
  stops: readonly IndexedRouteStop[],
): PlanRouteStop[] {
  const source: IndexedRouteStop[] =
    stops.length > 0
      ? [...stops]
      : [
          { stopId: boardStopId, seq: 1, name: boardName, location: board },
          { stopId: alightStopId, seq: 2, name: alightName, location: alight },
        ];
  let seenBoard = false;
  let seenAlight = false;
  return source.map((stop) => {
    const role = roleFor(stop.stopId, boardStopId, alightStopId, seenBoard, seenAlight);
    if (role === "board") {
      seenBoard = true;
    }
    if (role === "alight") {
      seenAlight = true;
    }
    return {
      stopId: stop.stopId,
      seq: stop.seq,
      name: stop.name,
      location: stop.location,
      role,
    };
  });
}

function geometryFor(
  boardStopId: string,
  alightStopId: string,
  boardName: LocalizedText,
  alightName: LocalizedText,
  board: GeoPoint,
  alight: GeoPoint,
  path: readonly GeoPoint[],
  stops: readonly IndexedRouteStop[],
): PlanLegGeometry {
  const placed = routeStops(
    boardStopId,
    alightStopId,
    boardName,
    alightName,
    board,
    alight,
    stops,
  );
  const line = placed.map((stop) => stop.location);
  return {
    boardStopId,
    alightStopId,
    boardName,
    alightName,
    board,
    alight,
    path: line.length >= 2 ? line : [...path],
    stops: placed,
  };
}

function cached<T>(
  store: Map<string, Promise<T>>,
  key: string,
  load: () => Promise<T>,
): Promise<T> {
  const existing = store.get(key);
  if (existing) {
    return existing;
  }
  const created = load();
  store.set(key, created);
  return created;
}

/**
 * Search direct rides and one MTR interchange, then drop any boarding the
 * passenger cannot reach. Missing ETAs stay missing. Results are the
 * fastest arrivals that remain.
 */
export async function planCatchableJourneys(
  request: JourneyPlanRequest,
  deps: PlanDeps,
): Promise<PlanEngineResult> {
  const departAt = new Date(request.departAt);
  if (Number.isNaN(departAt.getTime())) {
    throw new RangeError("departAt must be a valid date");
  }
  const limit = deps.limit ?? 5;
  const omitted: PlanOmitted = { miss: 0, noRealtime: 0 };
  const errors: OperatorError[] = [];
  const walkOnlyMin = estimateWalk({
    from: request.origin,
    to: request.destination,
  }).walkToStopMin;
  const candidates = searchCandidates(deps.catalog, request.origin, request.destination);
  const kmbCache = new Map<string, Promise<RealtimeDeparture[]>>();
  const ctbCache = new Map<string, Promise<RealtimeDeparture[]>>();
  const gmbCache = new Map<string, Promise<RealtimeDeparture[]>>();
  const mtrCache = new Map<string, Promise<RealtimeDeparture[]>>();

  const built = await Promise.all(
    candidates.map((candidate) =>
      evaluateCandidate(candidate, departAt, deps, omitted, errors, {
        kmbCache,
        ctbCache,
        gmbCache,
        mtrCache,
      }),
    ),
  );

  const journeys = built
    .filter((item): item is PlannedJourney => item !== null)
    .sort((a, b) => {
      const time = a.journey.totalJourneyMin - b.journey.totalJourneyMin;
      if (time !== 0) {
        return time;
      }
      const walk = a.journey.walkToStopMin - b.journey.walkToStopMin;
      if (walk !== 0) {
        return walk;
      }
      return a.journey.id.localeCompare(b.journey.id);
    })
    .slice(0, Math.max(1, limit))
    .map((item, index) => ({
      ...item,
      journey: { ...item.journey, rank: index + 1 },
    }));

  return { journeys, omitted, errors, walkOnlyMin };
}

interface Caches {
  kmbCache: Map<string, Promise<RealtimeDeparture[]>>;
  ctbCache: Map<string, Promise<RealtimeDeparture[]>>;
  gmbCache: Map<string, Promise<RealtimeDeparture[]>>;
  mtrCache: Map<string, Promise<RealtimeDeparture[]>>;
}

async function loadRows(
  candidate: JourneyCandidate,
  ride: MtrRide | null,
  deps: PlanDeps,
  errors: OperatorError[],
  caches: Caches,
): Promise<RealtimeDeparture[] | null> {
  try {
    if (candidate.kind === "surface" && candidate.route.operator === "KMB") {
      const { route } = candidate;
      return await cached(
        caches.kmbCache,
        `${candidate.board.stopId}:${route.route}:${route.serviceType}`,
        async () => {
          const payload = await deps.kmb.getRouteEta(
            candidate.board.stopId,
            route.route,
            route.serviceType,
          );
          return kmbDepartures(
            payload.data ?? [],
            candidate.board.stopId,
            deps.now,
            deps.catalog.jointRouteNumbers.has(route.route),
          );
        },
      );
    }
    if (candidate.kind === "surface" && candidate.route.operator === "CTB") {
      const { route } = candidate;
      return await cached(
        caches.ctbCache,
        `${candidate.board.stopId}:${route.route}`,
        async () => {
          const payload = await deps.ctb.getRouteStopEta(candidate.board.stopId, route.route);
          return ctbDepartures(
            payload.data ?? [],
            deps.now,
            deps.catalog.jointRouteNumbers.has(route.route),
          );
        },
      );
    }
    if (candidate.kind === "surface" && candidate.route.operator === "GMB") {
      const { route } = candidate;
      return await cached(
        caches.gmbCache,
        `${route.routeId}:${route.routeSeq}:${candidate.board.seq}`,
        async () => {
          const payload = await deps.gmb.getRouteStopEta(
            route.routeId,
            route.routeSeq,
            candidate.board.seq,
          );
          return gmbDepartures({
            etas: payload.data?.eta ?? null,
            stopId: candidate.board.stopId,
            stopSeq: candidate.board.seq,
            routeId: route.routeId,
            routeSeq: route.routeSeq,
            region: route.region,
            routeCode: route.routeCode,
            now: deps.now,
            observedAt: payload.generated_timestamp ?? deps.now.toISOString(),
          });
        },
      );
    }
    if (!ride) {
      return [];
    }
    return await cached(caches.mtrCache, `${ride.line}:${ride.board.stopId}`, async () => {
      const payload = await deps.mtr.getSchedule({
        line: ride.line,
        sta: ride.board.stopId,
        lang: "EN",
      });
      return mtrDepartures(payload, ride.line, ride.board.stopId).departures;
    });
  } catch (error) {
    const operator: Operator = ride ? "MTR" : candidate.kind === "surface" ? candidate.route.operator : "MTR";
    errors.push({
      operator,
      message: `${ride?.board.stopId ?? (candidate.kind === "surface" ? candidate.board.stopId : "mtr")}: ${errorMessage(error)}`,
    });
    return null;
  }
}

function noteOmission(omitted: PlanOmitted, reason: "miss" | "no-realtime"): void {
  if (reason === "miss") {
    omitted.miss += 1;
  } else {
    omitted.noRealtime += 1;
  }
}

async function evaluateCandidate(
  candidate: JourneyCandidate,
  departAt: Date,
  deps: PlanDeps,
  omitted: PlanOmitted,
  errors: OperatorError[],
  caches: Caches,
): Promise<PlannedJourney | null> {
  if (candidate.kind === "surface") {
    return evaluateSurface(candidate, departAt, deps, omitted, errors, caches);
  }
  return evaluateMtr(candidate, departAt, deps, omitted, errors, caches);
}

async function evaluateSurface(
  candidate: SurfaceCandidate,
  departAt: Date,
  deps: PlanDeps,
  omitted: PlanOmitted,
  errors: OperatorError[],
  caches: Caches,
): Promise<PlannedJourney | null> {
  const rows = await loadRows(candidate, null, deps, errors, caches);
  if (!rows) {
    noteOmission(omitted, "no-realtime");
    return null;
  }
  const picked = pickDeparture(
    rows,
    candidate.board.walkMin,
    deps.now,
    departAt,
    (row) => sameSurface(candidate, row),
  );
  if (picked === "miss" || picked === "no-realtime") {
    noteOmission(omitted, picked);
    return null;
  }
  const route = surfaceRoute(candidate, picked.departure.operator);
  if (!route || route.operator === "MTR") {
    noteOmission(omitted, "no-realtime");
    return null;
  }
  const leg: CatchableLegDraft = {
    operator: route.operator,
    route,
    boardStopId: candidate.board.stopId,
    alightStopId: candidate.alight.stopId,
    stopSeq: picked.departure.stopSeq ?? candidate.board.seq,
    walkToStopMin: candidate.board.walkMin,
    etaMin: picked.etaMin,
    inVehicleMin: candidate.rideMin,
    destinationLabel: headsign(picked.departure, candidate.destinationLabel),
    possiblyFull: route.operator === "GMB" && gmbFeedIndicatesFull(picked.departure.remarks),
  };
  const journey = assembleCatchableJourney({
    id: `${routeIdentityKey(route)}:${candidate.board.stopId}>${candidate.alight.stopId}`,
    rank: 1,
    legs: [leg],
    walkToDestinationMin: candidate.alight.walkMin,
    departAt,
  });
  if (!journey) {
    noteOmission(omitted, "no-realtime");
    return null;
  }
  return {
    journey,
    geometry: [
      geometryFor(
        candidate.board.stopId,
        candidate.alight.stopId,
        candidate.board.name,
        candidate.alight.name,
        candidate.board.location,
        candidate.alight.location,
        candidate.path,
        candidate.stops,
      ),
    ],
  };
}

function sameSurface(candidate: SurfaceCandidate, row: RealtimeDeparture): boolean {
  const route = candidate.route;
  if (route.operator === "KMB" || route.operator === "LWB") {
    return (
      (row.operator === "KMB" || row.operator === "LWB") &&
      (row.route.operator === "KMB" || row.route.operator === "LWB") &&
      row.route.route === route.route &&
      row.route.direction === route.direction &&
      row.route.serviceType === route.serviceType
    );
  }
  if (route.operator === "CTB") {
    return (
      row.operator === "CTB" &&
      row.route.operator === "CTB" &&
      row.route.route === route.route &&
      row.route.direction === route.direction
    );
  }
  if (route.operator === "GMB") {
    return (
      row.operator === "GMB" &&
      row.route.operator === "GMB" &&
      row.route.region === route.region &&
      row.route.routeId === route.routeId &&
      row.route.routeSeq === route.routeSeq
    );
  }
  return false;
}

function surfaceRoute(
  candidate: SurfaceCandidate,
  operator: Operator,
): CatchableLegDraft["route"] | null {
  const route = candidate.route;
  if ((route.operator === "KMB" || route.operator === "LWB") && (operator === "KMB" || operator === "LWB")) {
    return { ...route, operator };
  }
  if (route.operator === operator) {
    return route;
  }
  return null;
}

async function evaluateMtr(
  candidate: MtrCandidate,
  departAt: Date,
  deps: PlanDeps,
  omitted: PlanOmitted,
  errors: OperatorError[],
  caches: Caches,
): Promise<PlannedJourney | null> {
  const legs: CatchableLegDraft[] = [];
  const geometry: PlanLegGeometry[] = [];
  let earliest = 0;
  for (const [index, ride] of candidate.legs.entries()) {
    const rows = await loadRows(candidate, ride, deps, errors, caches);
    if (!rows) {
      noteOmission(omitted, "no-realtime");
      return null;
    }
    const walkToStopMin = index === 0 ? ride.board.walkMin : candidate.interchangeMin;
    const earliestMin = index === 0 ? walkToStopMin : earliest + walkToStopMin;
    const picked = pickDeparture(rows, earliestMin, deps.now, departAt, (row) =>
      classifyTrain(ride, row) === "ok",
    );
    if (picked === "miss" || picked === "no-realtime") {
      const shortTurn =
        picked === "no-realtime" && rows.some((row) => classifyTrain(ride, row) === "short");
      noteOmission(omitted, shortTurn ? "miss" : picked);
      return null;
    }
    const info = mtrInfo(picked.departure);
    if (!info) {
      noteOmission(omitted, "no-realtime");
      return null;
    }
    legs.push({
      operator: "MTR",
      route: { operator: "MTR", line: ride.line, direction: ride.apiDirection },
      boardStopId: ride.board.stopId,
      alightStopId: ride.alight.stopId,
      stopSeq: null,
      walkToStopMin,
      etaMin: picked.etaMin,
      inVehicleMin: ride.rideMin,
      destinationLabel: ride.alight.name,
      mtr: info,
    });
    geometry.push(
      geometryFor(
        ride.board.stopId,
        ride.alight.stopId,
        ride.board.name,
        ride.alight.name,
        ride.board.location,
        ride.alight.location,
        ride.path,
        ride.stops,
      ),
    );
    earliest = picked.etaMin + ride.rideMin;
  }
  const last = candidate.legs[candidate.legs.length - 1];
  const journey = assembleCatchableJourney({
    id: candidate.legs
      .map((ride) => `MTR:${ride.line}:${ride.apiDirection}:${ride.board.stopId}>${ride.alight.stopId}`)
      .join("+"),
    rank: 1,
    legs,
    walkToDestinationMin: last?.alight.walkMin ?? 0,
    departAt,
  });
  if (!journey) {
    noteOmission(omitted, "no-realtime");
    return null;
  }
  return { journey, geometry };
}
