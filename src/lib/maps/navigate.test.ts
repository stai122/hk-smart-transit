import assert from "node:assert/strict";
import { test } from "node:test";

import { haversineMeters, STREET_CIRCUITY, WALK_METRES_PER_MIN } from "./haversine";
import {
  formatWalkDistance,
  formatWalkMinutes,
  googleMapsWalkingUrl,
  walkApproach,
} from "./navigate";

const CENTRAL = { lat: 22.2849, lng: 114.1581 };
const ADMIRALTY = { lat: 22.2794, lng: 114.1646 };

test("Google Maps walking URL uses the stop coordinates and walking mode", () => {
  assert.equal(
    googleMapsWalkingUrl(CENTRAL),
    "https://www.google.com/maps/dir/?api=1&destination=22.284900,114.158100&travelmode=walking",
  );
  assert.equal(
    googleMapsWalkingUrl({ lat: 22.2, lng: 114 }),
    "https://www.google.com/maps/dir/?api=1&destination=22.200000,114.000000&travelmode=walking",
  );
});

test("Google Maps walking URL rejects a coordinate that is not a number", () => {
  assert.throws(() => googleMapsWalkingUrl({ lat: Number.NaN, lng: 114.1 }), RangeError);
});

test("walk approach multiplies the straight line by STREET_CIRCUITY 1.35", () => {
  assert.equal(STREET_CIRCUITY, 1.35);
  const approach = walkApproach(CENTRAL, ADMIRALTY);
  const straight = haversineMeters(CENTRAL, ADMIRALTY);
  assert.equal(approach.distanceMeters, straight * 1.35);
  assert.equal(approach.walkMin, approach.distanceMeters / WALK_METRES_PER_MIN);
  assert.ok(approach.distanceMeters > straight);
});

test("walk distance and minutes format for the map chip", () => {
  assert.equal(formatWalkDistance(420), "420 米");
  assert.equal(formatWalkDistance(1400), "1.4 公里");
  assert.equal(formatWalkMinutes(0.4), "<1 分鐘");
  assert.equal(formatWalkMinutes(6.2), "6 分鐘");
});
