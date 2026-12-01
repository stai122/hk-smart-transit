import assert from "node:assert/strict";
import { test } from "node:test";

import {
  EMPTY_PLACE_MEMORY,
  isBookmarked,
  listPlaces,
  MAX_RECENT_PLACES,
  readPlaceMemory,
  rememberPlace,
  toggleBookmark,
  writePlaceMemory,
} from "./memory";

const central = { name: "交易廣場", lat: 22.284, lng: 114.158 };
const admiralty = { name: "金鐘站", lat: 22.279, lng: 114.165 };

test("recent places stay on the device and bookmarks can be removed", () => {
  let memory = rememberPlace(EMPTY_PLACE_MEMORY, central, "2026-12-01T01:00:00.000Z");
  memory = rememberPlace(memory, admiralty, "2026-12-01T02:00:00.000Z");
  memory = rememberPlace(memory, central, "2026-12-01T03:00:00.000Z");
  assert.equal(memory.recent[0]?.name, "交易廣場");
  assert.equal(memory.recent.length, 2);
  memory = toggleBookmark(memory, admiralty, "2026-12-01T04:00:00.000Z");
  assert.equal(isBookmarked(memory, admiralty), true);
  const listed = listPlaces(memory, "");
  assert.equal(listed.bookmarks[0]?.name, "金鐘站");
  assert.equal(listed.recent.some((place) => place.name === "金鐘站"), false);
  const restored = readPlaceMemory(writePlaceMemory(memory));
  assert.equal(restored.bookmarks.length, 1);
  assert.equal(readPlaceMemory("{").recent.length, 0);
  let capped = EMPTY_PLACE_MEMORY;
  for (let index = 0; index < MAX_RECENT_PLACES + 3; index += 1) {
    capped = rememberPlace(
      capped,
      { name: `地點${index}`, lat: 22.3, lng: 114.1 + index / 1000 },
      "t",
    );
  }
  assert.equal(capped.recent.length, MAX_RECENT_PLACES);
  memory = toggleBookmark(memory, admiralty, "2026-12-01T05:00:00.000Z");
  assert.equal(isBookmarked(memory, admiralty), false);
});
