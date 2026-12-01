import {
  MTR_ENTRY_BUFFER_MIN,
  TRAFFIC_LIGHT_BUFFER_MIN,
} from "@/lib/types";
import type { GeoPoint } from "@/lib/types";

import type { WalkEstimate, WalkTimeProvider, WalkTimeRequest } from "./types";

const EARTH_RADIUS_M = 6_371_000;

/**
 * Hong Kong road correction. Walk minutes are
 * straight-line metres * 1.35 / 75 metres per minute.
 */
export const STREET_CIRCUITY = 1.35;

/** 4.5 km/h, a planning speed for a level walk. */
export const WALK_METRES_PER_MIN = 75;

export function haversineMeters(from: GeoPoint, to: GeoPoint): number {
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLat = ((to.lat - from.lat) * Math.PI) / 180;
  const dLng = ((to.lng - from.lng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Local baseline. Straight-line metres × {@link STREET_CIRCUITY} / 75, plus buffers. */
export function estimateWalk(request: WalkTimeRequest): WalkEstimate {
  const straight = haversineMeters(request.from, request.to);
  const distanceMeters = straight * STREET_CIRCUITY;
  const walkMin = distanceMeters / WALK_METRES_PER_MIN;
  const trafficLightBufferMin =
    (request.includeTrafficLightBuffer ?? true) ? TRAFFIC_LIGHT_BUFFER_MIN : 0;
  const mtrEntryBufferMin = request.enterMtrStation ? MTR_ENTRY_BUFFER_MIN : 0;
  return {
    provider: "haversine",
    distanceMeters,
    walkMin,
    trafficLightBufferMin,
    mtrEntryBufferMin,
    walkToStopMin: walkMin + trafficLightBufferMin + mtrEntryBufferMin,
  };
}

/** Local baseline. It does not call a routing service. */
export class HaversineWalkTimeProvider implements WalkTimeProvider {
  readonly id = "haversine" as const;

  async estimate(request: WalkTimeRequest): Promise<WalkEstimate> {
    return estimateWalk(request);
  }
}
