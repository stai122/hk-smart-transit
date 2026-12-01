/** How often the plan and departure screens ask for fresh live times. */
export const LIVE_REFRESH_MS = 30_000;

/** Wait for the map tap to settle before asking for a plan. */
export const PLAN_DEBOUNCE_MS = 300;

export function liveRefreshAction(input: {
  hidden: boolean;
  inFlight: boolean;
  elapsedMs: number;
  reason: "interval" | "visible";
}): "skip" | "fetch" {
  if (input.hidden || input.inFlight) {
    return "skip";
  }
  if (input.reason === "visible" && input.elapsedMs < LIVE_REFRESH_MS) {
    return "skip";
  }
  return "fetch";
}

/** One signal that aborts when any of the inputs abort. */
export function mergeAbortSignals(signals: readonly AbortSignal[]): AbortSignal {
  const controller = new AbortController();
  const abortFrom = (signal: AbortSignal) => {
    if (!controller.signal.aborted) {
      controller.abort(signal.reason);
    }
  };
  for (const signal of signals) {
    if (signal.aborted) {
      abortFrom(signal);
      return controller.signal;
    }
    signal.addEventListener("abort", () => abortFrom(signal), { once: true });
  }
  return controller.signal;
}
