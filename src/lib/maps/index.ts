import { GoogleMapsWalkTimeProvider } from "./google-maps";
import { HaversineWalkTimeProvider } from "./haversine";
import { OsrmWalkTimeProvider } from "./osrm";
import type { MapModule, WalkProviderId, WalkTimeProvider } from "./types";

export { haversineMeters, HaversineWalkTimeProvider } from "./haversine";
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
 * Map module seam. Leaflet and tile setup are intentionally absent.
 * The walk estimator is the only behaviour Phase 1 provides.
 */
export function createMapModule(
  walkTime: WalkTimeProvider = new HaversineWalkTimeProvider(),
): MapModule {
  return {
    id: walkTime.id === "google" ? "google" : "leaflet-osm",
    walkTime,
  };
}
