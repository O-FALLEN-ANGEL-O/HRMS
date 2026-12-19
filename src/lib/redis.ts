import "server-only";
import { getEnv } from "@/db/client";

/**
 * Optional Redis (Upstash, over HTTPS: Workers can't hold TCP connections to Redis).
 * Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN as secrets to turn it on;
 * without them every caller falls back to Cloudflare's own cache and rate limiters.
 * Calls time out fast and never throw, so Redis being slow or down can't take HR+ down.
 */
export async function redis(commands: (string | number)[][]): Promise<unknown[] | null> {
  let env: CloudflareEnv;
  try {
    env = await getEnv();
  } catch {
    return null;
  }
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(800),
    });
    if (!res.ok) return null;
    const out = (await res.json()) as { result?: unknown; error?: string }[];
    return out.map((r) => (r.error ? null : r.result));
  } catch {
    return null;
  }
}

export async function redisEnabled() {
  try {
    const env = await getEnv();
    return !!(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
  } catch {
    return false;
  }
}
