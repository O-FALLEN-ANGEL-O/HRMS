/**
 * Shared helpers for the local checks: sign in as a demo person, call a server
 * action directly (the way a script or attacker would), fetch with a cookie.
 * Local builds only. Needs `playwright-core`.
 */
const path = require("path");
const base = process.env.BASE || "http://localhost:8787";
if (!/localhost|127\.0\.0\.1/.test(base) && !process.env.I_OWN_THIS_SERVER) throw new Error("Run this against a local build, not production.");
// Server action ids and the page each one lives on, from the build. A hacker gets the same from the JS bundle.
const manifest = require(path.resolve(process.cwd(), ".next/server/server-reference-manifest.json"));
const ACTIONS = Object.fromEntries(
  Object.entries(manifest.node).map(([id, v]) => {
    const worker = Object.keys(v.workers)[0] || "app/(app)/home/page";
    const page =
      worker
        .replace(/^app/, "")
        .replace(/\/\([^)]+\)/g, "")
        .replace(/\/page$/, "")
        .replace(/\[\.*([^\]]+)\]/g, "x") || "/";
    return [v.exportedName, { id, path: page }];
  }),
);
const results = [];
const ok = (c, m) => {
  results.push([c, m]);
  console.log(`${c ? "ok  " : "FAIL"} ${m}`);
};

async function login(b, code) {
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  await p.goto(base + "/", { waitUntil: "networkidle" });
  if (!(await p.$(`input[name=code][value=${code}]`))) await p.click('button:has-text("anyone else")');
  await p.evaluate((c) => [...document.querySelectorAll("form")].find((f) => f.querySelector(`input[name=code][value=${c}]`)).requestSubmit(), code);
  await p.waitForURL(/home/, { timeout: 60000 });
  const cookie = (await ctx.cookies()).find((c) => c.name === "hrp_session").value;
  return { ctx, p, cookie: `hrp_session=${cookie}` };
}
const get = (path, cookie, headers = {}) => fetch(base + path, { redirect: "manual", headers: { ...(cookie ? { cookie } : {}), ...headers } });
// Calls a server action directly, the way a hacker would after reading the JS bundle.
async function act(name, args, cookie, { origin = base, form } = {}) {
  const a = ACTIONS[name];
  if (!a) throw new Error("no action " + name);
  const { id, path } = a;
  let body,
    ct = {};
  if (form) {
    body = new FormData();
    body.append("0", JSON.stringify(args.map((a) => (a === "$FORM" ? "$K1" : a))));
    for (const [k, v] of Object.entries(form)) body.append(`_1_${k}`, v);
  } else {
    body = JSON.stringify(args);
    ct = { "content-type": "text/plain;charset=UTF-8" };
  }
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    body,
    headers: { "next-action": id, origin, accept: "text/x-component", ...ct, ...(cookie ? { cookie } : {}) },
  });
  return { status: r.status, text: await r.text(), location: r.headers.get("location") || r.headers.get("x-action-redirect") };
}
// Refused = no success result came back (an error result, a redirect to sign-in, or an error status).
const denied = (r) =>
  !/"ok":true/.test(r.text) &&
  (/"ok":false/.test(r.text) ||
    /^1:null$/m.test(r.text) ||
    r.status >= 300 ||
    /login|denied=1/.test(r.location || "") ||
    /NEXT_REDIRECT|\/login|denied=1/.test(r.text));


module.exports = { base, ACTIONS, ok, results, login, get, act, denied };
