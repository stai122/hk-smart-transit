import type { GeoPoint } from "@/lib/types";

/** Walk estimators that can be swapped without changing journey types. */
export type WalkProviderId = "haversine" | "google" | "osrm";

/**
 * Leaflet + OpenStreetMap is the map UI. Google remains an alternate id
 * for a later walk provider. This module still only names that choice.
 */
export type MapModuleId = "leaflet-osm" | "google";

export interface WalkTimeRequest {
  from: GeoPoint;
  to: GeoPoint;
  /**
   * Add the 3-minute MTR entry buffer (gate and platform).
   * Leave this unset for bus and green-minibus stops.
   */
  enterMtrStation?: boolean;
  /**
   * Add the 1-minute traffic-light buffer. Defaults to true.
   * Set false only when the passenger is already past the crossing,
   * for example standing at the stop or inside the paid area.
   */
  includeTrafficLightBuffer?: boolean;
}

export interface WalkEstimate {
  provider: WalkProviderId;
  /** Street distance used for the estimate, in metres. */
  distanceMeters: number;
  /** Walking time before entry and signal buffers. */
  walkMin: number;
  trafficLightBufferMin: number;
  mtrEntryBufferMin: number;
  /**
   * `walkMin + trafficLightBufferMin + mtrEntryBufferMin`.
   * Compare realtime ETAs against this value. Do not add the buffers again.
   */
  walkToStopMin: number;
}

export interface WalkTimeProvider {
  readonly id: WalkProviderId;
  estimate(request: WalkTimeRequest): Promise<WalkEstimate>;
}

export interface MapModule {
  readonly id: MapModuleId;
  readonly walkTime: WalkTimeProvider;
}

export class WalkProviderNotConfiguredError extends Error {
  readonly provider: Exclude<WalkProviderId, "haversine">;
  readonly request: WalkTimeRequest;

  constructor(
    provider: Exclude<WalkProviderId, "haversine">,
    request: WalkTimeRequest,
  ) {
    super(
      `${provider} walk-time is a Phase 1 stub. No request is sent. Wire the provider in a later phase.`,
    );
    this.name = "WalkProviderNotConfiguredError";
    this.provider = provider;
    this.request = request;
  }
}
