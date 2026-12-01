import assert from "node:assert/strict";
import { test } from "node:test";

import { haversineMeters } from "./haversine";
import { hk80ToWgs84, wgs84ToHk80 } from "./hk80";

test("HK1980 matches the Lands Department transform for Exchange Square", () => {
  const grid = wgs84ToHk80(22.2849, 114.1583);
  assert.ok(Math.abs(grid.easting - 834353.827) < 2);
  assert.ok(Math.abs(grid.northing - 816223.768) < 2);
  const back = hk80ToWgs84({ easting: 834315, northing: 816118 });
  const drift = haversineMeters(back, { lat: 22.283944806, lng: 114.157923375 });
  assert.ok(drift < 2, `drift ${drift}`);
});
