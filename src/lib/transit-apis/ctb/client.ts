import type {
  CtbDirectionPath,
  CtbEtaResponse,
  CtbRouteListResponse,
  CtbRouteResponse,
  CtbRouteStopResponse,
  CtbStopResponse,
} from "./types";

/**
 * Citybus read API.
 * Phase 2 implements this. Phase 1 is the interface only.
 */
export interface CtbClient {
  listRoutes(): Promise<CtbRouteListResponse>;
  getRoute(route: string): Promise<CtbRouteResponse>;
  getStop(stopId: string): Promise<CtbStopResponse>;
  listRouteStops(
    route: string,
    direction: CtbDirectionPath,
  ): Promise<CtbRouteStopResponse>;
  getRouteStopEta(
    stopId: string,
    route: string,
  ): Promise<CtbEtaResponse>;
}
