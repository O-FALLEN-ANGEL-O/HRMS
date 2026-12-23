/**
 * Smoke test against a live HR+ (default https://hr.praxel.space): the pages and files that must
 * always work, the security headers, and that private areas stay private. About 12 light GETs,
 * safe for the Workers Free plan. Exit 1 on any failure.
 *   node scripts/smoke.mjs [https://your-host]
 */
const base = (process.argv[2] || process.env.SMOKE_URL || "https://hr.praxel.space").replace(/\/$/, "");
const fails = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) fails.push(what);
};
const get = (path, init = {}) => fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(15000), ...init });

const t0 = Date.now();
const home = await get("/");
const ms = Date.now() - t0;
const html = await home.text();
check(home.status === 200, `/ → ${home.status}`);
check(ms < 4000, `/ answered in ${ms} ms`);
check(/<title>[^<]*HR\+/.test(html), "/ has its title");
const h = home.headers;
check(/frame-ancestors/.test(h.get("content-security-policy") || ""), "CSP with frame-ancestors");
check(h.get("x-content-type-options") === "nosniff", "nosniff");
check(/max-age=\d{7,}/.test(h.get("strict-transport-security") || ""), "HSTS");
check(!/interest-cohort/.test(h.get("permissions-policy") || ""), "no dead Permissions-Policy features");

for (const [path, type] of [
  ["/login", "text/html"],
  ["/robots.txt", "text/plain"],
  ["/sitemap.xml", "xml"],
  ["/llms.txt", "text/markdown"],
  ["/.well-known/security.txt", "text/plain"],
]) {
  const r = await get(path);
  check(r.status === 200 && (r.headers.get("content-type") || "").includes(type), `${path} → ${r.status} ${r.headers.get("content-type")}`);
}
const missing = await get("/this-page-does-not-exist-" + Date.now());
check(missing.status === 404, `unknown page → ${missing.status}`);
const app = await get("/home");
check(app.status >= 300 && app.status < 400 && /login/.test(app.headers.get("location") || ""), `/home without an account → sign-in (${app.status})`);
const api = await get("/api/export");
check([401, 403].includes(api.status), `/api/export without an account → ${api.status}`);
const env = await get("/.env");
check(env.status === 404, `/.env → ${env.status}`);

console.log(`\n${fails.length ? `${fails.length} failed` : "all good"} against ${base}`);
process.exit(fails.length ? 1 : 0);
