import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";

import { GpsStatus } from "@/components/planner/gps-status";
import { haversineMeters, STREET_CIRCUITY } from "./haversine";
import {
  GPS_COPY,
  LIVE_GEO_OPTIONS,
  LIVE_ORIGIN_COMMIT_METRES,
  LiveLocationError,
  currentGeoSource,
  failureMessage,
  gpsBadgeLabel,
  isPoorAccuracy,
  liveLocationLayers,
  passengerPoint,
  recalculatedWalk,
  requestLiveFix,
  shouldCommitLiveOrigin,
  trackLiveFix,
  type LiveFailure,
  type LiveFix,
} from "./locate";
import { walkApproach } from "./navigate";

const STOP = { lat: 22.279, lng: 114.165 };
const PREVIOUS = { lat: 22.2849, lng: 114.1581 };

function position(lat: number, lng: number, accuracy: number): GeolocationPosition {
  return {
    coords: {
      latitude: lat,
      longitude: lng,
      accuracy,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON() {
        return {};
      },
    },
    timestamp: Date.now(),
    toJSON() {
      return {};
    },
  };
}

function positionError(code: 1 | 2 | 3): GeolocationPositionError {
  return {
    code,
    message: code === 1 ? "denied" : code === 2 ? "unavailable" : "timeout",
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  };
}

function mockGeo(behavior: {
  onGet?: (
    success: PositionCallback,
    error: PositionErrorCallback | null | undefined,
    options: PositionOptions | undefined,
  ) => void;
  onWatch?: (
    success: PositionCallback,
    error: PositionErrorCallback | null | undefined,
    options: PositionOptions | undefined,
  ) => number;
  onClear?: (id: number) => void;
}): Geolocation {
  return {
    getCurrentPosition(success, error, options) {
      behavior.onGet?.(success, error ?? null, options);
    },
    watchPosition(success, error, options) {
      return behavior.onWatch?.(success, error ?? null, options) ?? 1;
    },
    clearWatch(id) {
      behavior.onClear?.(id);
    },
  };
}

test("high-accuracy fix updates coordinates, renders the accuracy circle, and recalculates walk time", async () => {
  assert.equal(STREET_CIRCUITY, 1.35);
  const seen: PositionOptions[] = [];
  const captured: { watch: PositionCallback | null } = { watch: null };
  let cleared: number | null = null;
  const geo = mockGeo({
    onGet(success, _error, options) {
      seen.push(options ?? {});
      success(position(22.2812, 114.1554, 12));
    },
    onWatch(success, _error, options) {
      seen.push(options ?? {});
      captured.watch = success;
      return 7;
    },
    onClear(id) {
      cleared = id;
    },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { geolocation: geo },
  });
  Object.defineProperty(globalThis, "isSecureContext", {
    configurable: true,
    value: true,
  });

  const fixes: LiveFix[] = [];
  const stop = trackLiveFix({
    onFix(fix) {
      fixes.push(fix);
    },
    onError(failure) {
      assert.fail(failureMessage(failure));
    },
  }, currentGeoSource());

  assert.equal(fixes.length, 1);
  const fix = fixes[0];
  assert.ok(fix);
  assert.equal(fix.lat, 22.2812);
  assert.equal(fix.lng, 114.1554);
  assert.equal(fix.accuracyM, 12);
  assert.deepEqual(seen, [LIVE_GEO_OPTIONS, LIVE_GEO_OPTIONS]);
  assert.equal(LIVE_GEO_OPTIONS.enableHighAccuracy, true);
  assert.equal(LIVE_GEO_OPTIONS.timeout, 10_000);
  assert.equal(LIVE_GEO_OPTIONS.maximumAge, 10_000);

  const [circle, dot] = liveLocationLayers(fix);
  assert.equal(circle.kind, "accuracy-circle");
  assert.equal(circle.radiusMeters, 12);
  assert.equal(circle.center.lat, 22.2812);
  assert.equal(circle.center.lng, 114.1554);
  assert.ok(circle.fillOpacity > 0 && circle.fillOpacity < 0.5);
  assert.equal(dot.kind, "user-dot");
  assert.equal(dot.fillColor, "#2563EB");

  const before = walkApproach(PREVIOUS, STOP);
  const after = recalculatedWalk(fix, STOP);
  assert.equal(after.distanceMeters, haversineMeters({ lat: fix.lat, lng: fix.lng }, STOP) * STREET_CIRCUITY);
  assert.notEqual(after.walkMin, before.walkMin);
  assert.equal(shouldCommitLiveOrigin(PREVIOUS, fix, true), true);

  const moved = passengerPoint({ origin: PREVIOUS, live: fix, follow: true });
  assert.deepEqual(moved, { lat: fix.lat, lng: fix.lng });
  assert.notEqual(walkApproach(moved ?? PREVIOUS, STOP).walkMin, before.walkMin);

  const html = renderToStaticMarkup(createElement(GpsStatus, { fix, failure: null }));
  assert.match(html, /GPS ±12米/);
  assert.match(html, /data-accuracy-m="12"/);
  assert.equal(html.includes(GPS_COPY.poor), false);
  assert.equal(isPoorAccuracy(12), false);
  assert.equal(gpsBadgeLabel(12.4), "GPS ±12米");

  const notify = captured.watch;
  assert.ok(notify);
  notify(position(22.2825, 114.1562, 9));
  const next = fixes[1];
  assert.ok(next);
  assert.equal(next.accuracyM, 9);
  assert.notEqual(recalculatedWalk(next, STOP).walkMin, after.walkMin);
  assert.equal(liveLocationLayers(next)[0].radiusMeters, 9);

  stop();
  assert.equal(cleared, 7);
});

test("a low-accuracy fix above 100 metres shows the accuracy warning and still draws the circle", () => {
  const fix: LiveFix = { lat: 22.28, lng: 114.16, accuracyM: 180 };
  assert.equal(isPoorAccuracy(fix.accuracyM), true);
  assert.equal(isPoorAccuracy(POOR_EDGE()), true);
  const [circle] = liveLocationLayers(fix);
  assert.equal(circle.kind, "accuracy-circle");
  assert.equal(circle.radiusMeters, 180);
  const html = renderToStaticMarkup(createElement(GpsStatus, { fix, failure: null }));
  assert.match(html, /GPS ±180米/);
  assert.match(html, new RegExp(GPS_COPY.poor));
  assert.match(html, /role="status"/);
});

function POOR_EDGE(): number {
  return 100.1;
}

test("geolocation errors surface permission, timeout, and unavailable warnings", async () => {
  const cases: Array<{ code: 1 | 2 | 3; failure: LiveFailure; text: string }> = [
    { code: 1, failure: "permission-denied", text: GPS_COPY.permissionDenied },
    { code: 3, failure: "timeout", text: GPS_COPY.timeout },
    { code: 2, failure: "unavailable", text: GPS_COPY.unavailable },
  ];
  for (const item of cases) {
    let watched = false;
    const geo = mockGeo({
      onGet(_success, error) {
        error?.(positionError(item.code));
      },
      onWatch() {
        watched = true;
        return 1;
      },
    });
    const errors: LiveFailure[] = [];
    trackLiveFix(
      {
        onFix() {
          assert.fail("a failed reading must not become a fix");
        },
        onError(failure) {
          errors.push(failure);
        },
      },
      { geolocation: geo, secure: true },
    );
    assert.deepEqual(errors, [item.failure]);
    assert.equal(watched, false);
    const html = renderToStaticMarkup(createElement(GpsStatus, { fix: null, failure: item.failure }));
    assert.match(html, new RegExp(item.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(html, /role="alert"/);
    await assert.rejects(requestLiveFix({ geolocation: geo, secure: true }), (error: unknown) => {
      assert.ok(error instanceof LiveLocationError);
      assert.equal(error.failure, item.failure);
      return true;
    });
  }
});

test("insecure pages and missing geolocation do not ask for a fix", async () => {
  let called = false;
  const geo = mockGeo({
    onGet() {
      called = true;
    },
  });
  await assert.rejects(requestLiveFix({ geolocation: geo, secure: false }), (error: unknown) => {
    assert.ok(error instanceof LiveLocationError);
    assert.equal(error.failure, "insecure");
    return true;
  });
  assert.equal(called, false);
  const insecure = renderToStaticMarkup(
    createElement(GpsStatus, { fix: null, failure: "insecure" }),
  );
  assert.match(insecure, /安全連線/);

  await assert.rejects(requestLiveFix({ geolocation: null, secure: true }), (error: unknown) => {
    assert.ok(error instanceof LiveLocationError);
    assert.equal(error.failure, "unsupported");
    return true;
  });
});

test("a live follow keeps the fresh coordinates for walk time before the origin is committed", () => {
  assert.equal(LIVE_ORIGIN_COMMIT_METRES, 20);
  const near: LiveFix = { lat: PREVIOUS.lat + 0.00005, lng: PREVIOUS.lng, accuracyM: 8 };
  assert.equal(shouldCommitLiveOrigin(PREVIOUS, near, false), false);
  assert.equal(shouldCommitLiveOrigin(PREVIOUS, near, true), true);
  const point = passengerPoint({ origin: PREVIOUS, live: near, follow: true });
  assert.ok(point);
  assert.notEqual(walkApproach(point, STOP).distanceMeters, walkApproach(PREVIOUS, STOP).distanceMeters);
  assert.equal(
    walkApproach(point, STOP).distanceMeters,
    haversineMeters(point, STOP) * STREET_CIRCUITY,
  );
});
