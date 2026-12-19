import "server-only";
import { redis } from "./redis";

/**
 * Shared cache for small, read-mostly data (company settings, holiday calendars).
 * Redis when configured (one copy everywhere), otherwise Cloudflare's Cache API
 * (one copy per data centre; the app runs next to its database, so that's usually one).
 * Never put anything person-specific in here.
 */
const PREFIX = "https://cache.hr-plus.internal/";

async function edge(): Promise<Cache | null> {
  try {
    return (globalThis as { caches?: { default?: Cache } }).caches?.default ?? null;
  } catch {
    return null;
  }
}

export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const r = await redis([["GET", `c:${key}`]]);
  if (r && typeof r[0] === "string") {
    try {
      return JSON.parse(r[0]) as T;
    } catch {}
  }
  const c = r ? null : await edge();
  if (c) {
    const hit = await c.match(PREFIX + encodeURIComponent(key)).catch(() => undefined);
    if (hit) return (await hit.json()) as T;
  }
  const value = await load();
  const body = JSON.stringify(value);
  if (r) await redis([["SET", `c:${key}`, body, "EX", ttlSeconds]]);
  else if (c)
    await c
      .put(PREFIX + encodeURIComponent(key), new Response(body, { headers: { "content-type": "application/json", "cache-control": `max-age=${ttlSeconds}` } }))
      .catch(() => undefined);
  return value;
}

export async function purge(...keys: string[]) {
  await redis(keys.map((k) => ["DEL", `c:${k}`]));
  const c = await edge();
  if (c) await Promise.all(keys.map((k) => c.delete(PREFIX + encodeURIComponent(k)).catch(() => false)));
}
