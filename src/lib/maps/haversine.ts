import {
  MTR_ENTRY_BUFFER_MIN,
  TRAFFIC_LIGHT_BUFFER_MIN,
} from "@/lib/types";
import type { GeoPoint } from "@/lib/types";

import type { WalkEstimate, WalkTimeProvider, WalkTimeRequest } from "./types";

const EARTH_RADIUS_M = 6_371_000;

/**
 * Straight-line distance is shorter than a street walk.
 * 1.3 is only a baseline until OSRM or Google supplies a path.
 */
const STREET_CIRCUITY = 1.3;

/** 4.5 km/h, a planning speed for a level walk. */
const WALK_METRES_PER_MIN = 75;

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

/** Local baseline. It does not call a routing service. */
export class HaversineWalkTimeProvider implements WalkTimeProvider {
  readonly id = "haversine" as const;

  async estimate(request: WalkTimeRequest): Promise<WalkEstimate> {
    const straight = haversineMeters(request.from, request.to);
    const distanceMeters = straight * STREET_CIRCUITY;
    const walkMin = distanceMeters / WALK_METRES_PER_MIN;
    const trafficLightBufferMin =
      (request.includeTrafficLightBuffer ?? true)
        ? TRAFFIC_LIGHT_BUFFER_MIN
        : 0;
    const mtrEntryBufferMin = request.enterMtrStation ? MTR_ENTRY_BUFFER_MIN : 0;
    return {
      provider: this.id,
      distanceMeters,
      walkMin,
      trafficLightBufferMin,
      mtrEntryBufferMin,
      walkToStopMin: walkMin + trafficLightBufferMin + mtrEntryBufferMin,
    };
  }
}
