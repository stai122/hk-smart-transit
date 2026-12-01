import type { BusDirection } from "@/lib/types";

import type {
  IndexCtbVariant,
  IndexGmbRoute,
  IndexKmbVariant,
  IndexMtrStation,
  IndexStop,
  TransitIndex,
} from "./types";

export interface CtbStopRoute {
  route: string;
  direction: BusDirection;
  seq: number;
}

export interface KmbStopVisit {
  variant: IndexKmbVariant;
  seq: number;
}

export interface GmbStopVisit {
  route: IndexGmbRoute;
  routeSeq: number;
  stopSeq: number;
}

export interface TransitCatalog {
  index: TransitIndex;
  kmbStops: Map<string, IndexStop>;
  ctbStops: Map<string, IndexStop>;
  gmbStops: Map<string, IndexStop>;
  mtrStations: Map<string, IndexMtrStation>;
  kmbByRoute: Map<string, IndexKmbVariant[]>;
  ctbByRoute: Map<string, IndexCtbVariant[]>;
  kmbAtStop: Map<string, KmbStopVisit[]>;
  ctbAtStop: Map<string, CtbStopRoute[]>;
  gmbAtStop: Map<string, GmbStopVisit[]>;
  gmbById: Map<number, IndexGmbRoute>;
  jointRouteNumbers: Set<string>;
}

function stopMap(stops: readonly IndexStop[]): Map<string, IndexStop> {
  return new Map(stops.map((stop) => [stop.id, stop]));
}

/** In-memory lookups over a static index. Safe to reuse for the process lifetime. */
export function buildCatalog(index: TransitIndex): TransitCatalog {
  const kmbByRoute = new Map<string, IndexKmbVariant[]>();
  const kmbAtStop = new Map<string, KmbStopVisit[]>();
  for (const variant of index.kmb.variants) {
    const list = kmbByRoute.get(variant.route) ?? [];
    list.push(variant);
    kmbByRoute.set(variant.route, list);
    variant.stopIds.forEach((stopId, index) => {
      const visits = kmbAtStop.get(stopId) ?? [];
      visits.push({ variant, seq: index + 1 });
      kmbAtStop.set(stopId, visits);
    });
  }

  const ctbByRoute = new Map<string, IndexCtbVariant[]>();
  const ctbAtStop = new Map<string, CtbStopRoute[]>();
  for (const variant of index.ctb.variants) {
    const list = ctbByRoute.get(variant.route) ?? [];
    list.push(variant);
    ctbByRoute.set(variant.route, list);
    variant.stopIds.forEach((stopId, index) => {
      const visits = ctbAtStop.get(stopId) ?? [];
      visits.push({
        route: variant.route,
        direction: variant.direction,
        seq: index + 1,
      });
      ctbAtStop.set(stopId, visits);
    });
  }

  const gmbById = new Map<number, IndexGmbRoute>();
  const gmbAtStop = new Map<string, GmbStopVisit[]>();
  for (const route of index.gmb.routes) {
    gmbById.set(route.routeId, route);
    for (const direction of route.directions) {
      for (const stop of direction.stops) {
        const visits = gmbAtStop.get(stop.stopId) ?? [];
        visits.push({
          route,
          routeSeq: direction.routeSeq,
          stopSeq: stop.stopSeq,
        });
        gmbAtStop.set(stop.stopId, visits);
      }
    }
  }

  return {
    index,
    kmbStops: stopMap(index.kmb.stops),
    ctbStops: stopMap(index.ctb.stops),
    gmbStops: stopMap(index.gmb.stops),
    mtrStations: new Map(index.mtr.stations.map((station) => [station.code, station])),
    kmbByRoute,
    ctbByRoute,
    kmbAtStop,
    ctbAtStop,
    gmbAtStop,
    gmbById,
    jointRouteNumbers: new Set(index.jointRouteNumbers),
  };
}
