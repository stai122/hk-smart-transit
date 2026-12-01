import { GoogleMapsWalkTimeProvider } from "./google-maps";
import { HaversineWalkTimeProvider } from "./haversine";
import { OsrmWalkTimeProvider } from "./osrm";
import type { MapModule, WalkProviderId, WalkTimeProvider } from "./types";

export {
  estimateWalk,
  haversineMeters,
  HaversineWalkTimeProvider,
  STREET_CIRCUITY,
  WALK_METRES_PER_MIN,
} from "./haversine";
export { GoogleMapsWalkTimeProvider } from "./google-maps";
export { OsrmWalkTimeProvider } from "./osrm";
export { WalkProviderNotConfiguredError } from "./types";
export type {
  MapModule,
  MapModuleId,
  WalkEstimate,
  WalkProviderId,
  WalkTimeProvider,
  WalkTimeRequest,
} from "./types";

/** Default estimator is local haversine. Google and OSRM are unwired stubs. */
export function createWalkTimeProvider(
  id: WalkProviderId = "haversine",
): WalkTimeProvider {
  switch (id) {
    case "haversine":
      return new HaversineWalkTimeProvider();
    case "google":
      return new GoogleMapsWalkTimeProvider();
    case "osrm":
      return new OsrmWalkTimeProvider();
  }
}

/**
 * Walk-time seam. The Leaflet + OpenStreetMap UI lives in
 * `src/components/planner`. Google and OSRM walk providers stay unwired.
 */
export function createMapModule(
  walkTime: WalkTimeProvider = new HaversineWalkTimeProvider(),
): MapModule {
  return {
    id: walkTime.id === "google" ? "google" : "leaflet-osm",
    walkTime,
  };
}
