import type { GeoPoint } from "@/lib/types";

import { haversineMeters } from "./haversine";
import { walkApproach, type WalkApproach } from "./navigate";

/** Options required for a live passenger fix. */
export const LIVE_GEO_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 10_000,
  maximumAge: 10_000,
};

/** Above this, the fix is too coarse to trust a walk time without saying so. */
export const POOR_ACCURACY_METRES = 100;

/**
 * Plan and nearby queries follow the passenger, but not every jitter.
 * The on-screen walk uses the fresh fix immediately via {@link passengerPoint}.
 */
export const LIVE_ORIGIN_COMMIT_METRES = 20;

export type LiveFailure =
  | "permission-denied"
  | "timeout"
  | "unavailable"
  | "insecure"
  | "unsupported";

export interface LiveFix {
  lat: number;
  lng: number;
  accuracyM: number;
}

export interface GeoSource {
  geolocation: Geolocation | null;
  secure: boolean;
}

export interface AccuracyCircleLayer {
  kind: "accuracy-circle";
  center: GeoPoint;
  radiusMeters: number;
  color: string;
  fillColor: string;
  fillOpacity: number;
  opacity: number;
  weight: number;
}

export interface UserDotLayer {
  kind: "user-dot";
  center: GeoPoint;
  radiusPx: number;
  color: string;
  fillColor: string;
  weight: number;
  fillOpacity: number;
}

export const GPS_COPY = {
  permissionDenied: "未允許定位。請在瀏覽器開啟位置，或在地圖上點選起點。",
  timeout: "定位逾時。請再試，或在地圖上點選起點。",
  unavailable: "暫時無法取得位置。請在地圖上點選起點。",
  insecure: "此頁不是安全連線，瀏覽器不會提供精確定位。請在地圖上點選起點。",
  unsupported: "此瀏覽器不支援定位。請在地圖上點選起點。",
  poor: "定位偏差超過 100 米，步行時間僅供參考。",
} as const;

export function failureMessage(failure: LiveFailure): string {
  switch (failure) {
    case "permission-denied":
      return GPS_COPY.permissionDenied;
    case "timeout":
      return GPS_COPY.timeout;
    case "unavailable":
      return GPS_COPY.unavailable;
    case "insecure":
      return GPS_COPY.insecure;
    case "unsupported":
      return GPS_COPY.unsupported;
  }
}

export function gpsBadgeLabel(accuracyM: number): string {
  const rounded = Number.isFinite(accuracyM) ? Math.max(0, Math.round(accuracyM)) : 0;
  return `GPS ±${rounded}米`;
}

export function isPoorAccuracy(accuracyM: number): boolean {
  return !Number.isFinite(accuracyM) || accuracyM > POOR_ACCURACY_METRES;
}

export function livePoint(fix: LiveFix): GeoPoint {
  return { lat: fix.lat, lng: fix.lng };
}

export function samePlace(a: GeoPoint, b: GeoPoint): boolean {
  return Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;
}

/** Walk from the passenger. A live follow uses the newest fix, not the last committed origin. */
export function passengerPoint(input: {
  origin: GeoPoint | null;
  live: LiveFix | null;
  follow: boolean;
}): GeoPoint | null {
  if (input.follow && input.live) {
    return livePoint(input.live);
  }
  return input.origin;
}

export function recalculatedWalk(fix: LiveFix, stop: GeoPoint): WalkApproach {
  return walkApproach(livePoint(fix), stop);
}

export function shouldCommitLiveOrigin(current: GeoPoint | null, fix: LiveFix, force: boolean): boolean {
  if (force || !current) {
    return true;
  }
  return haversineMeters(current, livePoint(fix)) >= LIVE_ORIGIN_COMMIT_METRES;
}

/** Layers the Leaflet map draws for a live fix: translucent radius, then the blue dot. */
export function liveLocationLayers(fix: LiveFix): [AccuracyCircleLayer, UserDotLayer] {
  const center = livePoint(fix);
  const radiusMeters = Number.isFinite(fix.accuracyM) ? Math.max(0, fix.accuracyM) : 0;
  return [
    {
      kind: "accuracy-circle",
      center,
      radiusMeters,
      color: "#2563EB",
      fillColor: "#2563EB",
      fillOpacity: 0.18,
      opacity: 0.55,
      weight: 1,
    },
    {
      kind: "user-dot",
      center,
      radiusPx: 8,
      color: "#ffffff",
      fillColor: "#2563EB",
      weight: 3,
      fillOpacity: 1,
    },
  ];
}

export function currentGeoSource(): GeoSource {
  const secure = globalThis.isSecureContext === true;
  const geolocation =
    typeof globalThis.navigator === "undefined" ? null : (globalThis.navigator.geolocation ?? null);
  return { geolocation, secure };
}

function failureFrom(error: GeolocationPositionError): LiveFailure {
  if (error.code === error.PERMISSION_DENIED || error.code === 1) {
    return "permission-denied";
  }
  if (error.code === error.TIMEOUT || error.code === 3) {
    return "timeout";
  }
  return "unavailable";
}

function fixFrom(position: GeolocationPosition): LiveFix | null {
  const { latitude, longitude, accuracy } = position.coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  return {
    lat: latitude,
    lng: longitude,
    accuracyM: Number.isFinite(accuracy) ? Math.max(0, accuracy) : Number.POSITIVE_INFINITY,
  };
}

/**
 * One high-accuracy reading. Prefer {@link trackLiveFix} while the passenger
 * is following their location, so later fixes keep the dot and the walk current.
 */
export function requestLiveFix(source: GeoSource = currentGeoSource()): Promise<LiveFix> {
  return new Promise((resolve, reject) => {
    if (!source.secure) {
      reject(new LiveLocationError("insecure"));
      return;
    }
    const geolocation = source.geolocation;
    if (!geolocation) {
      reject(new LiveLocationError("unsupported"));
      return;
    }
    geolocation.getCurrentPosition(
      (position) => {
        const fix = fixFrom(position);
        if (!fix) {
          reject(new LiveLocationError("unavailable"));
          return;
        }
        resolve(fix);
      },
      (error) => {
        reject(new LiveLocationError(failureFrom(error)));
      },
      LIVE_GEO_OPTIONS,
    );
  });
}

export class LiveLocationError extends Error {
  readonly failure: LiveFailure;

  constructor(failure: LiveFailure) {
    super(failureMessage(failure));
    this.name = "LiveLocationError";
    this.failure = failure;
  }
}

/**
 * Reads a fix, then watches while the page is following the passenger.
 * Both calls use {@link LIVE_GEO_OPTIONS}. The returned function stops the watch.
 */
export function trackLiveFix(
  handlers: {
    onFix: (fix: LiveFix) => void;
    onError: (failure: LiveFailure) => void;
  },
  source: GeoSource = currentGeoSource(),
): () => void {
  let stopped = false;
  let watchId: number | null = null;
  const stop = () => {
    stopped = true;
    if (watchId !== null && source.geolocation) {
      source.geolocation.clearWatch(watchId);
      watchId = null;
    }
  };
  if (!source.secure) {
    handlers.onError("insecure");
    return stop;
  }
  const geolocation = source.geolocation;
  if (!geolocation) {
    handlers.onError("unsupported");
    return stop;
  }
  try {
    geolocation.getCurrentPosition(
      (position) => {
        if (stopped) {
          return;
        }
        const fix = fixFrom(position);
        if (!fix) {
          handlers.onError("unavailable");
          return;
        }
        handlers.onFix(fix);
        if (stopped) {
          return;
        }
        watchId = geolocation.watchPosition(
          (next) => {
            if (stopped) {
              return;
            }
            const watched = fixFrom(next);
            if (!watched) {
              handlers.onError("unavailable");
              return;
            }
            handlers.onFix(watched);
          },
          (error) => {
            if (!stopped) {
              handlers.onError(failureFrom(error));
            }
          },
          LIVE_GEO_OPTIONS,
        );
      },
      (error) => {
        if (!stopped) {
          handlers.onError(failureFrom(error));
        }
      },
      LIVE_GEO_OPTIONS,
    );
  } catch {
    if (!stopped) {
      handlers.onError("unavailable");
    }
  }
  return stop;
}
