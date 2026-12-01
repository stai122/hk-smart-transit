import type { GmbRegion } from "@/lib/types";

import type {
  GmbRouteCodesResponse,
  GmbRouteResponse,
  GmbRouteStopEtaResponse,
  GmbRouteStopsResponse,
  GmbStopDetailResponse,
  GmbStopEtaResponse,
} from "./types";

/**
 * Green-minibus read API.
 * Lookups take a region plus a route code or a route id so numbers do not collide.
 */
export interface GmbClient {
  listRouteCodes(region: GmbRegion): Promise<GmbRouteCodesResponse>;
  getRoute(region: GmbRegion, routeCode: string): Promise<GmbRouteResponse>;
  listRouteStops(
    routeId: number,
    routeSeq: number,
  ): Promise<GmbRouteStopsResponse>;
  getStop(stopId: number): Promise<GmbStopDetailResponse>;
  getStopEta(stopId: number): Promise<GmbStopEtaResponse>;
  getRouteStopEta(
    routeId: number,
    routeSeq: number,
    stopSeq: number,
  ): Promise<GmbRouteStopEtaResponse>;
}
