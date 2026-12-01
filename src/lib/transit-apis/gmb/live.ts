import { GMB_API_BASE } from "../endpoints";
import { fetchJson } from "../http";
import { fetchLiveJson } from "../live-gate";
import type { GmbClient } from "./client";
import type {
  GmbRouteCodesResponse,
  GmbRouteResponse,
  GmbRouteStopEtaResponse,
  GmbRouteStopsResponse,
  GmbStopDetailResponse,
  GmbStopEtaResponse,
} from "./types";

function gmbUrl(path: string): string {
  return `${GMB_API_BASE}${path}`;
}

export const gmbClient: GmbClient = {
  listRouteCodes(region) {
    return fetchJson<GmbRouteCodesResponse>(gmbUrl(`/route/${region}`));
  },
  getRoute(region, routeCode) {
    return fetchJson<GmbRouteResponse>(
      gmbUrl(`/route/${region}/${encodeURIComponent(routeCode)}`),
    );
  },
  listRouteStops(routeId, routeSeq) {
    return fetchJson<GmbRouteStopsResponse>(
      gmbUrl(`/route-stop/${routeId}/${routeSeq}`),
    );
  },
  getStop(stopId) {
    return fetchJson<GmbStopDetailResponse>(gmbUrl(`/stop/${stopId}`));
  },
  getStopEta(stopId) {
    return fetchLiveJson<GmbStopEtaResponse>(gmbUrl(`/eta/stop/${stopId}`));
  },
  getRouteStopEta(routeId, routeSeq, stopSeq) {
    return fetchLiveJson<GmbRouteStopEtaResponse>(
      gmbUrl(`/eta/route-stop/${routeId}/${routeSeq}/${stopSeq}`),
    );
  },
};
