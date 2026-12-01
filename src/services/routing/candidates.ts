import type { IndexMtrSequence, IndexStop, TransitCatalog } from "@/lib/data";
import { estimateWalk, haversineMeters } from "@/lib/maps";
import { MTR_ENTRY_BUFFER_MIN } from "@/lib/types";
import type {
  GeoPoint,
  LocalizedText,
  MtrLineCode,
  RouteIdentity,
} from "@/lib/types";
import { kmbBoundToDirection } from "@/lib/types";

/** Straight-line cap for the walk to a boarding or alighting stop. */
export const PLAN_RADIUS_M = 1200;

const MAX_NEARBY_STOPS = 8;
const MAX_PER_FAMILY = 4;
/** Urban bus speed along the stop-to-stop chain. 15 km/h. */
const BUS_METRES_PER_MIN = 250;
/** Heavy-rail speed along station spacing, including dwell. */
const MTR_METRES_PER_MIN = 550;
/** Used only to choose which candidates deserve a live ETA call. */
const PRE_RANK_WAIT_MIN = 3;

export interface BoardingPoint {
  stopId: string;
  name: LocalizedText;
  location: GeoPoint;
  /** 1-based sequence on the variant or MTR direction. */
  seq: number;
  distanceM: number;
  walkMin: number;
}

/** A stop on the indexed direction that has a real coordinate. */
export interface IndexedRouteStop {
  stopId: string;
  seq: number;
  name: LocalizedText;
  location: GeoPoint;
}

export interface SurfaceCandidate {
  kind: "surface";
  family: "kmb" | "ctb" | "gmb";
  route: RouteIdentity;
  board: BoardingPoint;
  alight: BoardingPoint;
  path: GeoPoint[];
  /** Every placed stop on this direction, including stops before and after the ride. */
  stops: IndexedRouteStop[];
  rideMin: number;
  destinationLabel: LocalizedText;
  estimateMin: number;
}

export interface MtrRide {
  line: MtrLineCode;
  /** Next-train direction. UT in the lines CSV is UP; DT is DOWN. */
  apiDirection: "UP" | "DOWN";
  /** Full direction sequence, used to reject trains that turn back early. */
  stations: readonly string[];
  board: BoardingPoint;
  alight: BoardingPoint;
  path: GeoPoint[];
  /** Every placed station on this direction. */
  stops: IndexedRouteStop[];
  rideMin: number;
}

export interface MtrCandidate {
  kind: "mtr";
  family: "mtr";
  legs: readonly MtrRide[];
  interchangeMin: number;
  estimateMin: number;
}

export type JourneyCandidate = SurfaceCandidate | MtrCandidate;

interface ChainStop {
  stopId: string;
  seq: number;
  location: GeoPoint | null;
  name: LocalizedText;
}

interface Pair {
  board: BoardingPoint;
  alight: BoardingPoint;
  path: GeoPoint[];
  stops: IndexedRouteStop[];
  rideMin: number;
  score: number;
}

function blankName(id: string): LocalizedText {
  return { en: id, tc: id, sc: id };
}

function pointOf(lat: number | null, lng: number | null): GeoPoint | null {
  if (lat === null || lng === null) {
    return null;
  }
  return { lat, lng };
}

function nearbyMap(
  rows: readonly { id: string; name: LocalizedText; lat: number | null; lng: number | null }[],
  place: GeoPoint,
  toward: "board" | "alight",
  enterMtr: boolean,
): Map<string, BoardingPoint> {
  const found: BoardingPoint[] = [];
  for (const row of rows) {
    const location = pointOf(row.lat, row.lng);
    if (!location) {
      continue;
    }
    const distanceM = haversineMeters(place, location);
    if (distanceM > PLAN_RADIUS_M) {
      continue;
    }
    const walkMin = estimateWalk({
      from: toward === "board" ? place : location,
      to: toward === "board" ? location : place,
      enterMtrStation: toward === "board" && enterMtr,
    }).walkToStopMin;
    found.push({
      stopId: row.id,
      name: row.name,
      location,
      seq: 0,
      distanceM,
      walkMin,
    });
  }
  found.sort((a, b) => a.distanceM - b.distanceM);
  return new Map(found.slice(0, MAX_NEARBY_STOPS).map((stop) => [stop.stopId, stop]));
}

function rideMinutes(points: readonly (GeoPoint | null)[], metresPerMin: number): number {
  let minutes = 0;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    if (from && to) {
      minutes += haversineMeters(from, to) / metresPerMin;
    } else {
      minutes += 2;
    }
  }
  return Math.max(1, minutes);
}

function placedStops(chain: readonly ChainStop[]): IndexedRouteStop[] {
  return chain.flatMap((stop) =>
    stop.location
      ? [{ stopId: stop.stopId, seq: stop.seq, name: stop.name, location: stop.location }]
      : [],
  );
}

function bestPair(
  chain: readonly ChainStop[],
  origins: Map<string, BoardingPoint>,
  dests: Map<string, BoardingPoint>,
  metresPerMin: number,
): Pair | null {
  let best: Pair | null = null;
  for (let boardIndex = 0; boardIndex < chain.length; boardIndex += 1) {
    const origin = origins.get(chain[boardIndex]?.stopId ?? "");
    const boardStop = chain[boardIndex];
    if (!origin || !boardStop) {
      continue;
    }
    for (let alightIndex = boardIndex + 1; alightIndex < chain.length; alightIndex += 1) {
      const alightStop = chain[alightIndex];
      const dest = alightStop ? dests.get(alightStop.stopId) : undefined;
      if (!dest || !alightStop) {
        continue;
      }
      const slice = chain.slice(boardIndex, alightIndex + 1);
      const rideMin = rideMinutes(
        slice.map((stop) => stop.location),
        metresPerMin,
      );
      const score = origin.walkMin + PRE_RANK_WAIT_MIN + rideMin + dest.walkMin;
      if (best && score >= best.score) {
        continue;
      }
      const path = slice.flatMap((stop) => (stop.location ? [stop.location] : []));
      const stops = placedStops(chain);
      best = {
        board: { ...origin, seq: boardStop.seq, name: boardStop.name },
        alight: { ...dest, seq: alightStop.seq, name: alightStop.name },
        path: path.length > 0 ? path : [origin.location, dest.location],
        stops:
          stops.length > 0
            ? stops
            : [
                {
                  stopId: boardStop.stopId,
                  seq: boardStop.seq,
                  name: boardStop.name,
                  location: origin.location,
                },
                {
                  stopId: alightStop.stopId,
                  seq: alightStop.seq,
                  name: alightStop.name,
                  location: dest.location,
                },
              ],
        rideMin,
        score,
      };
    }
  }
  return best;
}

function chainFromStops(
  ids: readonly { stopId: string; seq: number }[],
  stops: Map<string, IndexStop>,
): ChainStop[] {
  return ids.map((item) => {
    const stop = stops.get(item.stopId);
    return {
      stopId: item.stopId,
      seq: item.seq,
      location: pointOf(stop?.lat ?? null, stop?.lng ?? null),
      name: stop?.name ?? blankName(item.stopId),
    };
  });
}

function surfaceCandidates(catalog: TransitCatalog, origin: GeoPoint, destination: GeoPoint): SurfaceCandidate[] {
  const found: SurfaceCandidate[] = [];
  const kmbOrigins = nearbyMap(catalog.index.kmb.stops, origin, "board", false);
  const kmbDests = nearbyMap(catalog.index.kmb.stops, destination, "alight", false);
  const seenKmb = new Set<string>();
  for (const stop of kmbOrigins.values()) {
    for (const visit of catalog.kmbAtStop.get(stop.stopId) ?? []) {
      const key = `${visit.variant.route}:${visit.variant.bound}:${visit.variant.serviceType}`;
      if (seenKmb.has(key)) {
        continue;
      }
      seenKmb.add(key);
      const pair = bestPair(
        chainFromStops(
          visit.variant.stopIds.map((stopId, index) => ({ stopId, seq: index + 1 })),
          catalog.kmbStops,
        ),
        kmbOrigins,
        kmbDests,
        BUS_METRES_PER_MIN,
      );
      if (!pair) {
        continue;
      }
      found.push({
        kind: "surface",
        family: "kmb",
        route: {
          operator: "KMB",
          route: visit.variant.route,
          direction: kmbBoundToDirection(visit.variant.bound),
          serviceType: visit.variant.serviceType,
        },
        board: pair.board,
        alight: pair.alight,
        path: pair.path,
        stops: pair.stops,
        rideMin: pair.rideMin,
        destinationLabel: visit.variant.destination,
        estimateMin: pair.score,
      });
    }
  }

  const ctbOrigins = nearbyMap(catalog.index.ctb.stops, origin, "board", false);
  const ctbDests = nearbyMap(catalog.index.ctb.stops, destination, "alight", false);
  const seenCtb = new Set<string>();
  for (const stop of ctbOrigins.values()) {
    for (const visit of catalog.ctbAtStop.get(stop.stopId) ?? []) {
      const key = `${visit.route}:${visit.direction}`;
      if (seenCtb.has(key)) {
        continue;
      }
      seenCtb.add(key);
      const variant = (catalog.ctbByRoute.get(visit.route) ?? []).find(
        (item) => item.direction === visit.direction,
      );
      if (!variant) {
        continue;
      }
      const pair = bestPair(
        chainFromStops(
          variant.stopIds.map((stopId, index) => ({ stopId, seq: index + 1 })),
          catalog.ctbStops,
        ),
        ctbOrigins,
        ctbDests,
        BUS_METRES_PER_MIN,
      );
      if (!pair) {
        continue;
      }
      found.push({
        kind: "surface",
        family: "ctb",
        route: { operator: "CTB", route: variant.route, direction: variant.direction },
        board: pair.board,
        alight: pair.alight,
        path: pair.path,
        stops: pair.stops,
        rideMin: pair.rideMin,
        destinationLabel: variant.destination,
        estimateMin: pair.score,
      });
    }
  }

  const gmbOrigins = nearbyMap(catalog.index.gmb.stops, origin, "board", false);
  const gmbDests = nearbyMap(catalog.index.gmb.stops, destination, "alight", false);
  const seenGmb = new Set<string>();
  for (const stop of gmbOrigins.values()) {
    for (const visit of catalog.gmbAtStop.get(stop.stopId) ?? []) {
      const key = `${visit.route.routeId}:${visit.routeSeq}`;
      if (seenGmb.has(key)) {
        continue;
      }
      seenGmb.add(key);
      const direction = visit.route.directions.find((item) => item.routeSeq === visit.routeSeq);
      if (!direction) {
        continue;
      }
      const ordered = direction.stops.slice().sort((a, b) => a.stopSeq - b.stopSeq);
      const pair = bestPair(
        chainFromStops(
          ordered.map((item) => ({ stopId: item.stopId, seq: item.stopSeq })),
          catalog.gmbStops,
        ),
        gmbOrigins,
        gmbDests,
        BUS_METRES_PER_MIN,
      );
      if (!pair) {
        continue;
      }
      found.push({
        kind: "surface",
        family: "gmb",
        route: {
          operator: "GMB",
          region: visit.route.region,
          routeId: visit.route.routeId,
          routeCode: visit.route.routeCode,
          routeSeq: direction.routeSeq,
        },
        board: pair.board,
        alight: pair.alight,
        path: pair.path,
        stops: pair.stops,
        rideMin: pair.rideMin,
        destinationLabel: direction.destination,
        estimateMin: pair.score,
      });
    }
  }
  return found;
}

function stationRows(catalog: TransitCatalog): IndexStop[] {
  return catalog.index.mtr.stations.map((station) => ({
    id: station.code,
    name: station.name,
    lat: station.lat,
    lng: station.lng,
  }));
}

function mtrChain(sequence: IndexMtrSequence, catalog: TransitCatalog): ChainStop[] {
  return sequence.stations.map((code, index) => {
    const station = catalog.mtrStations.get(code);
    return {
      stopId: code,
      seq: index + 1,
      location: pointOf(station?.lat ?? null, station?.lng ?? null),
      name: station?.name ?? blankName(code),
    };
  });
}

function toRide(
  sequence: IndexMtrSequence,
  pair: Pair,
): MtrRide {
  return {
    line: sequence.line,
    apiDirection: sequence.direction === "UT" ? "UP" : "DOWN",
    stations: sequence.stations,
    board: pair.board,
    alight: pair.alight,
    path: pair.path,
    stops: pair.stops,
    rideMin: pair.rideMin,
  };
}

function stationPoint(
  code: string,
  catalog: TransitCatalog,
  walkMin: number,
): BoardingPoint | null {
  const station = catalog.mtrStations.get(code);
  const location = pointOf(station?.lat ?? null, station?.lng ?? null);
  if (!station || !location) {
    return null;
  }
  return {
    stopId: code,
    name: station.name,
    location,
    seq: 0,
    distanceM: 0,
    walkMin,
  };
}

function mtrCandidates(catalog: TransitCatalog, origin: GeoPoint, destination: GeoPoint): MtrCandidate[] {
  const origins = nearbyMap(stationRows(catalog), origin, "board", true);
  const dests = nearbyMap(stationRows(catalog), destination, "alight", false);
  const directs: MtrCandidate[] = [];
  for (const sequence of catalog.index.mtr.sequences) {
    const pair = bestPair(mtrChain(sequence, catalog), origins, dests, MTR_METRES_PER_MIN);
    if (!pair) {
      continue;
    }
    directs.push({
      kind: "mtr",
      family: "mtr",
      legs: [toRide(sequence, pair)],
      interchangeMin: 0,
      estimateMin: pair.score,
    });
  }

  const positions = new Map<string, { sequence: IndexMtrSequence; index: number }[]>();
  for (const sequence of catalog.index.mtr.sequences) {
    sequence.stations.forEach((code, index) => {
      const list = positions.get(code) ?? [];
      list.push({ sequence, index });
      positions.set(code, list);
    });
  }
  const transfers: MtrCandidate[] = [];
  const originStops = [...origins.values()].slice(0, 4);
  const destStops = [...dests.values()].slice(0, 4);
  for (const board of originStops) {
    for (const alight of destStops) {
      if (board.stopId === alight.stopId) {
        continue;
      }
      let best: MtrCandidate | null = null;
      for (const start of positions.get(board.stopId) ?? []) {
        for (const end of positions.get(alight.stopId) ?? []) {
          if (
            start.sequence.line === end.sequence.line &&
            start.sequence.direction === end.sequence.direction
          ) {
            continue;
          }
          const after = new Map<string, number>();
          for (let index = start.index + 1; index < start.sequence.stations.length; index += 1) {
            const code = start.sequence.stations[index];
            if (code) {
              after.set(code, index);
            }
          }
          for (let index = 0; index < end.index; index += 1) {
            const code = end.sequence.stations[index];
            const startIndex = code ? after.get(code) : undefined;
            if (!code || startIndex === undefined) {
              continue;
            }
            const interchange = stationPoint(code, catalog, 0);
            if (!interchange) {
              continue;
            }
            const first = bestPair(
              mtrChain(start.sequence, catalog).slice(start.index, startIndex + 1),
              new Map([[board.stopId, board]]),
              new Map([[code, { ...interchange, walkMin: 0 }]]),
              MTR_METRES_PER_MIN,
            );
            const second = bestPair(
              mtrChain(end.sequence, catalog).slice(index, end.index + 1),
              new Map([[code, { ...interchange, walkMin: 0 }]]),
              new Map([[alight.stopId, alight]]),
              MTR_METRES_PER_MIN,
            );
            if (!first || !second) {
              continue;
            }
            const estimateMin =
              board.walkMin +
              PRE_RANK_WAIT_MIN +
              first.rideMin +
              MTR_ENTRY_BUFFER_MIN +
              second.rideMin +
              alight.walkMin;
            if (best && estimateMin >= best.estimateMin) {
              continue;
            }
            best = {
              kind: "mtr",
              family: "mtr",
              legs: [toRide(start.sequence, first), toRide(end.sequence, second)],
              interchangeMin: MTR_ENTRY_BUFFER_MIN,
              estimateMin,
            };
          }
        }
      }
      if (best) {
        transfers.push(best);
      }
    }
  }
  return [...directs, ...transfers];
}

function capFamily(candidates: readonly JourneyCandidate[]): JourneyCandidate[] {
  const groups = new Map<string, JourneyCandidate[]>();
  for (const candidate of candidates) {
    const list = groups.get(candidate.family) ?? [];
    list.push(candidate);
    groups.set(candidate.family, list);
  }
  const capped: JourneyCandidate[] = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.estimateMin - b.estimateMin);
    capped.push(...list.slice(0, MAX_PER_FAMILY));
  }
  return capped;
}

/**
 * Direct bus, green-minibus, and MTR rides, plus one MTR interchange.
 * Ranked by a walk + ride estimate so only a few need a live ETA.
 */
export function searchCandidates(
  catalog: TransitCatalog,
  origin: GeoPoint,
  destination: GeoPoint,
): JourneyCandidate[] {
  return capFamily([
    ...surfaceCandidates(catalog, origin, destination),
    ...mtrCandidates(catalog, origin, destination),
  ]);
}
