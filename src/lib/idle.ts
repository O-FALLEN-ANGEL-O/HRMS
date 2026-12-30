/**
 * Run small jobs that can wait (registering the service worker, console
 * notices, warming caches) when the browser is idle, so they never compete
 * with the first paint or with scrolling. Never for anything the person is
 * waiting for. Falls back to a short timeout where requestIdleCallback is
 * missing (older Safari). Returns a cancel function for effects.
 */
export function whenIdle(job: () => void, timeout = 2000): () => void {
  if (typeof window === "undefined") return () => {};
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(job, { timeout });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = setTimeout(job, 200);
  return () => clearTimeout(id);
}
