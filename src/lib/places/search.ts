import { hk80ToWgs84 } from "@/lib/maps/hk80";

/** One row from the Lands Department location search. */
export interface OfficialPlace {
  nameZH?: string;
  addressZH?: string;
  districtZH?: string;
  x?: number;
  y?: number;
}

export interface PlaceHit {
  name: string;
  address: string;
  district: string;
  lat: number;
  lng: number;
}

const NOISE = ["自動心臟", "廁所", "WiFi", "Wi-Fi", "升降機", "回收"];

function noise(name: string): boolean {
  return NOISE.some((word) => name.includes(word));
}

/**
 * Keep place-like hits, prefer a name that contains the query,
 * and convert HK1980 grid coordinates to WGS84.
 */
export function rankPlaces(query: string, rows: readonly OfficialPlace[], limit = 8): PlaceHit[] {
  const needle = query.trim();
  if (!needle) {
    return [];
  }
  const ranked: { score: number; hit: PlaceHit }[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const name = row.nameZH?.trim() ?? "";
    if (!name || noise(name)) {
      continue;
    }
    if (typeof row.x !== "number" || typeof row.y !== "number") {
      continue;
    }
    if (!Number.isFinite(row.x) || !Number.isFinite(row.y)) {
      continue;
    }
    const point = hk80ToWgs84({ easting: row.x, northing: row.y });
    const key = `${name}|${point.lat.toFixed(4)}|${point.lng.toFixed(4)}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    let score = 3;
    if (name === needle) {
      score = 0;
    } else if (name.startsWith(needle)) {
      score = 1;
    } else if (name.includes(needle)) {
      score = 2;
    }
    ranked.push({
      score,
      hit: {
        name,
        address: row.addressZH?.trim() ?? "",
        district: row.districtZH?.trim() ?? "",
        lat: point.lat,
        lng: point.lng,
      },
    });
  }
  ranked.sort((left, right) => left.score - right.score || left.hit.name.localeCompare(right.hit.name, "zh-Hant"));
  return ranked.slice(0, limit).map((item) => item.hit);
}
