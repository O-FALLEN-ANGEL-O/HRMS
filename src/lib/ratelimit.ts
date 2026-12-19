import "server-only";
import { getEnv } from "@/db/client";
import { UserError } from "./action";
import { redis } from "./redis";

/**
 * Per-person limits on actions people could spam (posts, comments, letters, exports).
 * "fast": 30 a minute. "slow": 6 a minute. Redis (if set up) counts globally and exactly;
 * otherwise Cloudflare's Rate Limiting binding counts at each edge location.
 */
const RULES = { fast: { limit: 30, window: 60, binding: "RL_ACT_FAST" }, slow: { limit: 6, window: 60, binding: "RL_ACT_SLOW" } } as const;
export type Pace = keyof typeof RULES;

export async function allowed(pace: Pace, key: string): Promise<boolean> {
  const rule = RULES[pace];
  const bucket = `rl:${pace}:${key}:${Math.floor(Date.now() / 1000 / rule.window)}`;
  const r = await redis([
    ["INCR", bucket],
    ["EXPIRE", bucket, rule.window + 5],
  ]);
  if (r && typeof r[0] === "number") return r[0] <= rule.limit;
  try {
    const env = await getEnv();
    const binding = env[rule.binding];
    if (!binding) return true;
    return (await binding.limit({ key })).success;
  } catch {
    return true;
  }
}

/** Throws a friendly error when someone goes too fast. */
export async function throttle(pace: Pace, action: string, who: string) {
  if (!(await allowed(pace, `${action}:${who}`))) throw new UserError("You're doing that a lot. Wait a minute, then try again.");
}
