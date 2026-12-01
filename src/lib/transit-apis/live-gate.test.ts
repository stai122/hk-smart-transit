import assert from "node:assert/strict";
import { test } from "node:test";

import {
  LIVE_ETA_CONCURRENCY,
  LIVE_ETA_TIMEOUT_MS,
  LIVE_ETA_TTL_MS,
  createLiveGate,
} from "./live-gate";

test("live ETA settings stay short, capped, and under the refresh interval", () => {
  assert.equal(LIVE_ETA_TTL_MS, 15_000);
  assert.ok(LIVE_ETA_TTL_MS < 30_000);
  assert.equal(LIVE_ETA_CONCURRENCY, 3);
  assert.equal(LIVE_ETA_TIMEOUT_MS, 10_000);
});

test("a live ETA is reused until the cache expires", async () => {
  let time = 1_000;
  let calls = 0;
  const gate = createLiveGate({
    ttlMs: 1_000,
    concurrency: 2,
    now: () => time,
    fetchJson: async () => {
      calls += 1;
      return { calls };
    },
  });
  assert.deepEqual(await gate.fetch("https://example.test/a"), { calls: 1 });
  assert.deepEqual(await gate.fetch("https://example.test/a"), { calls: 1 });
  time += 1_001;
  assert.deepEqual(await gate.fetch("https://example.test/a"), { calls: 2 });
  assert.equal(calls, 2);
});

test("overlapping calls for the same live ETA share one request", async () => {
  let calls = 0;
  let release: (value: { ok: boolean }) => void = () => {};
  const gate = createLiveGate({
    ttlMs: 1_000,
    concurrency: 2,
    fetchJson: () => {
      calls += 1;
      return new Promise((resolve) => {
        release = resolve;
      });
    },
  });
  const first = gate.fetch("https://example.test/same");
  const second = gate.fetch("https://example.test/same");
  await Promise.resolve();
  assert.equal(calls, 1);
  release({ ok: true });
  assert.deepEqual(await first, { ok: true });
  assert.deepEqual(await second, { ok: true });
});

test("a failed live ETA is not cached", async () => {
  let calls = 0;
  const gate = createLiveGate({
    ttlMs: 10_000,
    concurrency: 2,
    fetchJson: async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error("feed down");
      }
      return { ok: true };
    },
  });
  await assert.rejects(gate.fetch("https://example.test/err"), /feed down/);
  assert.deepEqual(await gate.fetch("https://example.test/err"), { ok: true });
  assert.equal(calls, 2);
});

test("live ETA calls wait when the concurrency cap is full", async () => {
  const resolvers: Array<() => void> = [];
  const gate = createLiveGate({
    ttlMs: 10_000,
    concurrency: 2,
    fetchJson: (url) =>
      new Promise((resolve) => {
        resolvers.push(() => resolve({ n: Number(url.slice(-1)) }));
      }),
  });
  const first = gate.fetch("https://example.test/1");
  const second = gate.fetch("https://example.test/2");
  const third = gate.fetch("https://example.test/3");
  await Promise.resolve();
  assert.equal(gate.pending(), 2);
  assert.equal(resolvers.length, 2);
  const finishFirst = resolvers[0];
  assert.ok(finishFirst);
  finishFirst();
  assert.deepEqual(await first, { n: 1 });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(gate.pending(), 2);
  assert.equal(resolvers.length, 3);
  const finishSecond = resolvers[1];
  const finishThird = resolvers[2];
  if (!finishSecond || !finishThird) {
    throw new Error("expected the queued live calls to start");
  }
  finishSecond();
  finishThird();
  assert.deepEqual(await second, { n: 2 });
  assert.deepEqual(await third, { n: 3 });
  assert.equal(gate.pending(), 0);
});
