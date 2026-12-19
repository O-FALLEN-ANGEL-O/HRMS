/**
 * Edge guard: runs in worker.ts before Next.js or any database is touched.
 * Cheap checks first (method, size, scanner paths), then rate limits from
 * Cloudflare's Rate Limiting bindings, which count in memory at each edge
 * location (no network round trip, no extra Workers request).
 */

export type Tier = "page" | "write" | "auth" | "api" | "heavy";
export type Limiter = { limit(opts: { key: string }): Promise<{ success: boolean }> };
export type Limiters = Partial<Record<"RL_PAGE" | "RL_WRITE" | "RL_AUTH" | "RL_API" | "RL_HEAVY" | "RL_IP", Limiter>>;

export const MAX_BODY = 10 * 1024 * 1024; // server actions allow 9 MB; anything bigger is refused here

const TIER_BINDING: Record<Tier, keyof Limiters> = { page: "RL_PAGE", write: "RL_WRITE", auth: "RL_AUTH", api: "RL_API", heavy: "RL_HEAVY" };

/** Public pages that sign people in, up or reset passwords: brute-force targets. */
const AUTH_PATHS = new Set(["/", "/login", "/signup", "/demo"]);
const HEAVY = [/^\/api\/assistant/, /^\/api\/export/, /^\/api\/csv\//, /^\/api\/selfie/, /^\/api\/documents\/[^/]+\/download/];
/** Probes for other software. Answer instantly instead of waking the app. */
const SCANNER =
  /(^|\/)(\.env|\.git|\.svn|\.hg|\.DS_Store|wp-admin|wp-login|wp-content|wp-includes|xmlrpc\.php|phpmyadmin|cgi-bin|vendor\/phpunit|actuator|server-status|\.aws|\.ssh|id_rsa|config\.json|web\.config|backup|dump\.sql)(\/|$)|\.(php|asp|aspx|jsp|cgi|sql|bak|old|swp)$/i;
const STATIC = /^\/(_next\/static|errors\/|icons\/|fonts\/|comp\.wasm|favicon|apple-icon|icon\.svg|manifest|robots\.txt|sitemap\.xml|BingSiteAuth\.xml|llms(-full)?\.txt|sw\.js|offline\.html)/;

export function classify(method: string, path: string, headers: Headers): Tier | null {
  if (STATIC.test(path)) return null;
  const m = method.toUpperCase();
  if (path.startsWith("/api/v1/")) return "api";
  if (HEAVY.some((r) => r.test(path))) return "heavy";
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return "page";
  if (AUTH_PATHS.has(path.replace(/\/$/, "") || "/") || path.startsWith("/invite/") || path.startsWith("/verify/")) return "auth";
  void headers;
  return "write";
}

/** Who to count against: the session (so offices behind one IP don't share a bucket), else the IP. */
export function subject(tier: Tier, headers: Headers, ip: string) {
  if (tier === "auth") return `ip:${ip}`;
  if (tier === "api") {
    const auth = headers.get("authorization") ?? "";
    return auth ? `key:${auth.slice(-24)}` : `ip:${ip}`;
  }
  const session = /(?:^|;\s*)hrp_session=([^;]+)/.exec(headers.get("cookie") ?? "")?.[1];
  return session ? `s:${decodeURIComponent(session).slice(0, 80)}` : `ip:${ip}`;
}

export type Verdict = { ok: true; tier: Tier | null } | { ok: false; status: 404 | 405 | 413 | 429; reason: string; retryAfter?: number; tier: Tier | null };

export async function guard(request: Request, env: Limiters): Promise<Verdict> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  if (SCANNER.test(path) && !path.startsWith("/.well-known/")) return { ok: false, status: 404, reason: "scanner", tier: null };
  const isApi = path.startsWith("/api/");
  if (!["GET", "HEAD", "POST", "OPTIONS"].includes(method) && !(isApi && ["PUT", "PATCH", "DELETE"].includes(method)))
    return { ok: false, status: 405, reason: "method", tier: null };
  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) return { ok: false, status: 413, reason: "body", tier: null };
  if (path.length > 2048 || url.search.length > 4096) return { ok: false, status: 413, reason: "url", tier: null };

  const tier = classify(method, path, request.headers);
  if (!tier) return { ok: true, tier };
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  // Ceiling per IP across everything, so rotating fake session cookies doesn't escape the limits.
  const ceiling = env.RL_IP ? await env.RL_IP.limit({ key: `ip:${ip}` }) : { success: true };
  if (!ceiling.success) return { ok: false, status: 429, reason: "ip", retryAfter: 60, tier };
  const binding = env[TIER_BINDING[tier]];
  if (binding) {
    const r = await binding.limit({ key: `${tier}:${subject(tier, request.headers, ip)}` });
    if (!r.success) return { ok: false, status: 429, reason: tier, retryAfter: 60, tier };
  }
  return { ok: true, tier };
}
