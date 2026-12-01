import type {
  KmbEtaResponse,
  KmbRouteListResponse,
  KmbRouteStopResponse,
  KmbStopResponse,
} from "./types";

/**
 * KMB and LWB read API.
 * Phase 2 implements this against the etabus feed. Phase 1 is the interface only.
 */
export interface KmbLwbClient {
  listRoutes(): Promise<KmbRouteListResponse>;
  getStop(stopId: string): Promise<KmbStopResponse>;
  listRouteStops(
    route: string,
    bound: "O" | "I",
    serviceType: string,
  ): Promise<KmbRouteStopResponse>;
  getStopEta(stopId: string): Promise<KmbEtaResponse>;
  getRouteEta(
    stopId: string,
    route: string,
    serviceType: number,
  ): Promise<KmbEtaResponse>;
}
