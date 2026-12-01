import type { GeoPoint } from "@/lib/types";

/** Read a map point from a query string. A missing value is not coordinate 0. */
export function readMapPoint(
  params: URLSearchParams,
  latKey: string,
  lngKey: string,
): GeoPoint | null {
  const latRaw = params.get(latKey);
  const lngRaw = params.get(lngKey);
  if (latRaw === null || lngRaw === null || latRaw.trim() === "" || lngRaw.trim() === "") {
    return null;
  }
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  return { lat, lng };
}
