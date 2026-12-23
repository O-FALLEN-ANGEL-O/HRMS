/**
 * Turns a failed server call into words people can act on. A thrown fetch error means the
 * request may never have reached HR+ (offline, hotel Wi-Fi blocking it, a dropped signal).
 */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /Failed to fetch|NetworkError|Load failed|network|fetch failed|ERR_INTERNET|ERR_NETWORK|connection/i.test(msg);
}

/** True for Next.js redirect / not-found signals, which must be re-thrown, not shown as errors. */
export function isNextSignal(e: unknown): boolean {
  return !!e && typeof e === "object" && "digest" in e && /^NEXT_/.test(String((e as { digest: unknown }).digest));
}

export const NETWORK_MESSAGE = "Couldn't reach HR+. Check your connection and try again. Nothing was saved.";
export const FAILED_MESSAGE = "That didn't go through. Try again in a moment.";
