/** A public place the passenger picked. Stored only on this device. */
export interface SavedPlace {
  id: string;
  name: string;
  lat: number;
  lng: number;
  savedAt: string;
}

export interface PlaceMemory {
  recent: SavedPlace[];
  bookmarks: SavedPlace[];
}

export const PLACE_MEMORY_KEY = "hk-smart-transit.places";
export const MAX_RECENT_PLACES = 8;
export const MAX_BOOKMARKS = 12;

export const EMPTY_PLACE_MEMORY: PlaceMemory = { recent: [], bookmarks: [] };

export function placeId(place: { name: string; lat: number; lng: number }): string {
  return `${place.name.trim()}|${place.lat.toFixed(5)}|${place.lng.toFixed(5)}`;
}

function isPlace(value: unknown): value is SavedPlace {
  if (!value || typeof value !== "object") {
    return false;
  }
  const place = value as Partial<SavedPlace>;
  return (
    typeof place.id === "string" &&
    typeof place.name === "string" &&
    place.name.trim().length > 0 &&
    typeof place.lat === "number" &&
    typeof place.lng === "number" &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng) &&
    typeof place.savedAt === "string"
  );
}

export function readPlaceMemory(raw: string | null): PlaceMemory {
  if (!raw) {
    return EMPTY_PLACE_MEMORY;
  }
  try {
    const parsed = JSON.parse(raw) as { recent?: unknown; bookmarks?: unknown };
    const recent = Array.isArray(parsed.recent) ? parsed.recent.filter(isPlace) : [];
    const bookmarks = Array.isArray(parsed.bookmarks) ? parsed.bookmarks.filter(isPlace) : [];
    return {
      recent: recent.slice(0, MAX_RECENT_PLACES),
      bookmarks: bookmarks.slice(0, MAX_BOOKMARKS),
    };
  } catch {
    return EMPTY_PLACE_MEMORY;
  }
}

export function writePlaceMemory(memory: PlaceMemory): string {
  return JSON.stringify({
    recent: memory.recent.slice(0, MAX_RECENT_PLACES),
    bookmarks: memory.bookmarks.slice(0, MAX_BOOKMARKS),
  });
}

export function rememberPlace(
  memory: PlaceMemory,
  place: { name: string; lat: number; lng: number },
  savedAt: string,
): PlaceMemory {
  const next: SavedPlace = {
    id: placeId(place),
    name: place.name.trim(),
    lat: place.lat,
    lng: place.lng,
    savedAt,
  };
  if (!next.name) {
    return memory;
  }
  return {
    recent: [next, ...memory.recent.filter((item) => item.id !== next.id)].slice(0, MAX_RECENT_PLACES),
    bookmarks: memory.bookmarks.map((item) =>
      item.id === next.id ? { ...item, name: next.name, lat: next.lat, lng: next.lng } : item,
    ),
  };
}

export function toggleBookmark(
  memory: PlaceMemory,
  place: { name: string; lat: number; lng: number },
  savedAt: string,
): PlaceMemory {
  const id = placeId(place);
  if (memory.bookmarks.some((item) => item.id === id)) {
    return { ...memory, bookmarks: memory.bookmarks.filter((item) => item.id !== id) };
  }
  const name = place.name.trim();
  if (!name) {
    return memory;
  }
  const saved: SavedPlace = { id, name, lat: place.lat, lng: place.lng, savedAt };
  return {
    ...memory,
    bookmarks: [saved, ...memory.bookmarks.filter((item) => item.id !== id)].slice(0, MAX_BOOKMARKS),
  };
}

export function isBookmarked(
  memory: PlaceMemory,
  place: { name: string; lat: number; lng: number },
): boolean {
  return memory.bookmarks.some((item) => item.id === placeId(place));
}

/** Bookmarks first, then recent places that are not already bookmarked. */
export function listPlaces(memory: PlaceMemory, query: string): {
  bookmarks: SavedPlace[];
  recent: SavedPlace[];
} {
  const needle = query.trim().toLowerCase();
  const matches = (place: SavedPlace) => !needle || place.name.toLowerCase().includes(needle);
  const bookmarks = memory.bookmarks.filter(matches);
  const saved = new Set(bookmarks.map((place) => place.id));
  return {
    bookmarks,
    recent: memory.recent.filter((place) => matches(place) && !saved.has(place.id)),
  };
}
