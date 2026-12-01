import { fetchJson } from "./http";

/** Live ETAs are reused briefly so a refresh and a second screen share one reply. */
export const LIVE_ETA_TTL_MS = 15_000;

/** Official ETA calls in flight at once. Bulk sync downloads do not use this gate. */
export const LIVE_ETA_CONCURRENCY = 3;

/** A stuck official feed must not hold the passenger screen. */
export const LIVE_ETA_TIMEOUT_MS = 10_000;

export interface LiveGate {
  fetch<T>(url: string, timeoutMs?: number): Promise<T>;
  /** How many official calls are running, not how many are waiting. */
  pending(): number;
}

interface LiveGateOptions {
  ttlMs: number;
  concurrency: number;
  now?: () => number;
  fetchJson: (url: string, timeoutMs: number) => Promise<unknown>;
}

interface CacheEntry {
  expires: number;
  value: unknown;
}

/**
 * Short-lived cache, in-flight dedupe, and a concurrency cap for live ETA calls.
 * Failures are not cached. Identical URLs that overlap share one request.
 */
export function createLiveGate(options: LiveGateOptions): LiveGate {
  const now = options.now ?? Date.now;
  const cache = new Map<string, CacheEntry>();
  const inflight = new Map<string, Promise<unknown>>();
  let active = 0;
  const waiting: Array<() => void> = [];

  const acquire = () =>
    new Promise<void>((resolve) => {
      if (active < options.concurrency) {
        active += 1;
        resolve();
        return;
      }
      waiting.push(() => {
        active += 1;
        resolve();
      });
    });

  const release = () => {
    active -= 1;
    const next = waiting.shift();
    if (next) {
      next();
    }
  };

  return {
    pending: () => active,
    fetch<T>(url: string, timeoutMs = LIVE_ETA_TIMEOUT_MS): Promise<T> {
      const hit = cache.get(url);
      if (hit && hit.expires > now()) {
        return Promise.resolve(hit.value as T);
      }
      const existing = inflight.get(url);
      if (existing) {
        return existing as Promise<T>;
      }
      const run = (async () => {
        await acquire();
        try {
          const value = (await options.fetchJson(url, timeoutMs)) as T;
          cache.set(url, { expires: now() + options.ttlMs, value });
          return value;
        } finally {
          release();
          inflight.delete(url);
        }
      })();
      inflight.set(url, run);
      return run;
    },
  };
}

const sharedGate = createLiveGate({
  ttlMs: LIVE_ETA_TTL_MS,
  concurrency: LIVE_ETA_CONCURRENCY,
  fetchJson,
});

/** Live ETA request. Static sync downloads keep using `fetchJson` directly. */
export function fetchLiveJson<T>(url: string, timeoutMs = LIVE_ETA_TIMEOUT_MS): Promise<T> {
  return sharedGate.fetch<T>(url, timeoutMs);
}
