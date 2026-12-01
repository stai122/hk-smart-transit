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

function assertWalkingUrl(
  url: string,
  expected: { origin?: string; destination: string },
): void {
  assert.equal(
    url,
    expected.origin
      ? `https://www.google.com/maps/dir/?api=1&origin=${expected.origin}&destination=${expected.destination}&travelmode=walking`
      : `https://www.google.com/maps/dir/?api=1&destination=${expected.destination}&travelmode=walking`,
  );
  const parsed = new URL(url);
  assert.equal(parsed.protocol, "https:");
  assert.equal(parsed.host, "www.google.com");
  assert.equal(parsed.pathname, "/maps/dir/");
  assert.equal(parsed.searchParams.get("api"), "1");
  assert.equal(parsed.searchParams.get("travelmode"), "walking");
  assert.equal(parsed.searchParams.get("destination"), expected.destination);
  assert.equal(parsed.searchParams.get("origin"), expected.origin ?? null);
  const keys = [...parsed.searchParams.keys()];
  assert.deepEqual(keys, expected.origin ? ["api", "origin", "destination", "travelmode"] : ["api", "destination", "travelmode"]);
}

test("Google Maps walking URL uses the stop coordinates and walking mode", () => {
  assertWalkingUrl(googleMapsWalkingUrl(CENTRAL), { destination: "22.284900,114.158100" });
  assertWalkingUrl(googleMapsWalkingUrl({ lat: 22.2, lng: 114 }), { destination: "22.200000,114.000000" });
  assertWalkingUrl(googleMapsWalkingUrl(CENTRAL, null), { destination: "22.284900,114.158100" });
});

test("Google Maps walking URL includes a live origin and rounds coordinates", () => {
  const user = { lat: 22.28123456, lng: 114.15540049 };
  const stop = { lat: 22.27944444, lng: 114.16459999 };
  assertWalkingUrl(googleMapsWalkingUrl(stop, user), {
    origin: "22.281235,114.155400",
    destination: "22.279444,114.164600",
  });
});

test("Google Maps walking URL rejects a coordinate that is not a number", () => {
  assert.throws(() => googleMapsWalkingUrl({ lat: Number.NaN, lng: 114.1 }), RangeError);
  assert.throws(() => googleMapsWalkingUrl(CENTRAL, { lat: 22.2, lng: Number.POSITIVE_INFINITY }), RangeError);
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
  assert.equal(formatWalkMinutes(240), "4 小時");
  assert.equal(formatWalkMinutes(241), "4 小時 1 分鐘");
});
