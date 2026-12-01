import { CTB_API_BASE } from "../endpoints";
import { fetchJson } from "../http";
import { fetchLiveJson } from "../live-gate";
import type { CtbClient } from "./client";
import type {
  CtbEtaResponse,
  CtbRouteListResponse,
  CtbRouteResponse,
  CtbRouteStopResponse,
  CtbStopResponse,
} from "./types";

function ctbUrl(path: string): string {
  return `${CTB_API_BASE}${path}`;
}

export const ctbClient: CtbClient = {
  listRoutes() {
    return fetchJson<CtbRouteListResponse>(ctbUrl("/route/CTB"));
  },
  getRoute(route) {
    return fetchJson<CtbRouteResponse>(ctbUrl(`/route/CTB/${encodeURIComponent(route)}`));
  },
  getStop(stopId) {
    return fetchJson<CtbStopResponse>(ctbUrl(`/stop/${encodeURIComponent(stopId)}`));
  },
  listRouteStops(route, direction) {
    return fetchJson<CtbRouteStopResponse>(
      ctbUrl(
        `/route-stop/CTB/${encodeURIComponent(route)}/${direction}`,
      ),
    );
  },
  getRouteStopEta(stopId, route) {
    return fetchLiveJson<CtbEtaResponse>(
      ctbUrl(`/eta/CTB/${encodeURIComponent(stopId)}/${encodeURIComponent(route)}`),
    );
  },
};
