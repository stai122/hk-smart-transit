import type { GeoPoint } from "@/lib/types";

import { haversineMeters, STREET_CIRCUITY, WALK_METRES_PER_MIN } from "./haversine";

export interface WalkApproach {
  /** Street metres: straight-line distance × {@link STREET_CIRCUITY}. */
  distanceMeters: number;
  /** Minutes at {@link WALK_METRES_PER_MIN} over that street distance. Buffers are not added. */
  walkMin: number;
}

function formatCoord(value: number): string {
  if (!Number.isFinite(value)) {
    throw new RangeError("coordinate must be finite");
  }
  return value.toFixed(6);
}

/**
 * Google Maps walking directions to an exact stop coordinate.
 * When the passenger's live coordinates are known they are the origin.
 * Otherwise the origin is omitted and Google Maps uses the device location.
 * Turn-by-turn stays in Google Maps. This app only builds the link.
 */
export function googleMapsWalkingUrl(destination: GeoPoint, origin?: GeoPoint | null): string {
  const lat = formatCoord(destination.lat);
  const lng = formatCoord(destination.lng);
  if (origin) {
    const originLat = formatCoord(origin.lat);
    const originLng = formatCoord(origin.lng);
    return `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}&destination=${lat},${lng}&travelmode=walking`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`;
}

/** Straight-line bearing corrected by the Hong Kong street factor. */
export function walkApproach(from: GeoPoint, to: GeoPoint): WalkApproach {
  const distanceMeters = haversineMeters(from, to) * STREET_CIRCUITY;
  return {
    distanceMeters,
    walkMin: distanceMeters / WALK_METRES_PER_MIN,
  };
}

export function formatWalkDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) {
    return "";
  }
  if (meters >= 950) {
    const km = meters / 1000;
    return `${km >= 10 ? km.toFixed(0) : km.toFixed(1)} 公里`;
  }
  return `${Math.round(meters)} 米`;
}

export function formatWalkMinutes(minutes: number): string {
  if (!Number.isFinite(minutes)) {
    return "";
  }
  const rounded = Math.round(minutes);
  if (rounded < 1) {
    return "<1 分鐘";
  }
  if (rounded < 60) {
    return `${rounded} 分鐘`;
  }
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest === 0 ? `${hours} 小時` : `${hours} 小時 ${rest} 分鐘`;
}
