import type { GmbRegion } from "@/lib/types";

import type {
  GmbRouteCodesResponse,
  GmbRouteResponse,
  GmbRouteStopEtaResponse,
  GmbStopDetailResponse,
} from "./types";

/**
 * Green-minibus read API.
 * Lookups take a region plus a route code or a route id so numbers do not collide.
 * Phase 2 implements this. Phase 1 is the interface only.
 */
export interface GmbClient {
  listRouteCodes(region: GmbRegion): Promise<GmbRouteCodesResponse>;
  getRoute(region: GmbRegion, routeCode: string): Promise<GmbRouteResponse>;
  getStop(stopId: number): Promise<GmbStopDetailResponse>;
  getRouteStopEta(
    routeId: number,
    routeSeq: number,
    stopSeq: number,
  ): Promise<GmbRouteStopEtaResponse>;
}
