import { KMB_API_BASE } from "../endpoints";
import { fetchJson } from "../http";
import type { KmbLwbClient } from "./client";
import type {
  KmbEtaResponse,
  KmbRouteListResponse,
  KmbRouteStopResponse,
  KmbStopListResponse,
  KmbStopResponse,
} from "./types";

function kmbUrl(path: string): string {
  return `${KMB_API_BASE}${path}`;
}

export const kmbLwbClient: KmbLwbClient = {
  listRoutes() {
    return fetchJson<KmbRouteListResponse>(kmbUrl("/route/"));
  },
  getStop(stopId) {
    return fetchJson<KmbStopResponse>(kmbUrl(`/stop/${encodeURIComponent(stopId)}`));
  },
  listRouteStops(route, bound, serviceType) {
    return fetchJson<KmbRouteStopResponse>(
      kmbUrl(
        `/route-stop/${encodeURIComponent(route)}/${bound}/${encodeURIComponent(serviceType)}`,
      ),
    );
  },
  getStopEta(stopId) {
    return fetchJson<KmbEtaResponse>(
      kmbUrl(`/stop-eta/${encodeURIComponent(stopId)}`),
    );
  },
  getRouteEta(stopId, route, serviceType) {
    return fetchJson<KmbEtaResponse>(
      kmbUrl(
        `/eta/${encodeURIComponent(stopId)}/${encodeURIComponent(route)}/${serviceType}`,
      ),
    );
  },
};

/** Bulk route-stop list used by the sync script. The per-route method stays on the client. */
export function listAllKmbRouteStops(): Promise<KmbRouteStopResponse> {
  return fetchJson<KmbRouteStopResponse>(kmbUrl("/route-stop"));
}

export function listAllKmbStops(): Promise<KmbStopListResponse> {
  return fetchJson<KmbStopListResponse>(kmbUrl("/stop"));
}
