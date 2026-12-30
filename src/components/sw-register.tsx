"use client";

import { useEffect } from "react";
import { whenIdle } from "@/lib/idle";

/** Registers the service worker that makes HR+ installable. */
export function ServiceWorker() {
  // Not urgent: register once the page is idle, so it never delays the first paint.
  useEffect(
    () =>
      whenIdle(() => {
        if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(() => {});
      }, 5000),
    [],
  );
  return null;
}
