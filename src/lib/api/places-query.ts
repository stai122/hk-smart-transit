import { rankPlaces, type OfficialPlace, type PlaceHit } from "@/lib/places/search";

const PLACES_URL = "https://www.map.gov.hk/gs/api/v1.0.0/locationSearch";

export function parsePlaceQuery(params: URLSearchParams): { q: string } | { error: string } {
  const q = params.get("q")?.trim() ?? "";
  if (!q) {
    return { error: "q is required." };
  }
  if (q.length > 40) {
    return { error: "q is too long." };
  }
  return { q };
}

export async function queryPlaces(
  q: string,
  fetchJson: (url: string) => Promise<unknown> = defaultFetch,
): Promise<{ status: number; body: { places: PlaceHit[] } | { error: string } }> {
  try {
    const payload = await fetchJson(`${PLACES_URL}?q=${encodeURIComponent(q)}`);
    const rows = Array.isArray(payload) ? (payload as OfficialPlace[]) : [];
    return { status: 200, body: { places: rankPlaces(q, rows) } };
  } catch {
    return { status: 200, body: { places: [] } };
  }
}

async function defaultFetch(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "hk-smart-transit" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json() as Promise<unknown>;
}
