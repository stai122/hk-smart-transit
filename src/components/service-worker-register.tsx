"use client";

import { useEffect } from "react";

/** Registers the baseline service worker in production only. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      return;
    }
    if (!("serviceWorker" in navigator)) {
      return;
    }
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // The networked app still works when registration fails.
    });
  }, []);

  return null;
}
