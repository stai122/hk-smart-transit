import assert from "node:assert/strict";
import { test } from "node:test";

import {
  LIVE_REFRESH_MS,
  PLAN_DEBOUNCE_MS,
  liveRefreshAction,
  mergeAbortSignals,
} from "./refresh";

test("live times refresh every 30 seconds after a short debounce", () => {
  assert.equal(LIVE_REFRESH_MS, 30_000);
  assert.equal(PLAN_DEBOUNCE_MS, 300);
  assert.ok(PLAN_DEBOUNCE_MS < LIVE_REFRESH_MS);
});

test("a hidden tab or a request already running does not start another", () => {
  assert.equal(
    liveRefreshAction({ hidden: true, inFlight: false, elapsedMs: 30_000, reason: "interval" }),
    "skip",
  );
  assert.equal(
    liveRefreshAction({ hidden: false, inFlight: true, elapsedMs: 30_000, reason: "interval" }),
    "skip",
  );
  assert.equal(
    liveRefreshAction({ hidden: false, inFlight: false, elapsedMs: 30_000, reason: "interval" }),
    "fetch",
  );
});

test("returning to the tab refreshes only after 30 seconds", () => {
  assert.equal(
    liveRefreshAction({ hidden: false, inFlight: false, elapsedMs: 5_000, reason: "visible" }),
    "skip",
  );
  assert.equal(
    liveRefreshAction({ hidden: false, inFlight: false, elapsedMs: 30_000, reason: "visible" }),
    "fetch",
  );
});

test("merged abort follows the first signal that aborts", () => {
  const first = new AbortController();
  const second = new AbortController();
  const merged = mergeAbortSignals([first.signal, second.signal]);
  assert.equal(merged.aborted, false);
  second.abort();
  assert.equal(merged.aborted, true);
});
