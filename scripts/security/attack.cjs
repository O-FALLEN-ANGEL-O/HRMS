/**
 * What an attacker would try against HR+: no account, forged cookies, an employee
 * reading other people's data, calling admin-only server actions directly,
 * CSRF, stored XSS, leaked files, headers, sign-out and password guessing.
 *
 * Run against a LOCAL build with the demo company (never production):
 *   npx opennextjs-cloudflare build && npx wrangler dev --port 8787
 *   CHROME=/path/to/chrome node scripts/security/attack.cjs
 * Needs `playwright-core` (npx -y -p playwright-core node scripts/security/attack.cjs).
 * Exits 1 if any check fails. See docs/LAUNCH_CHECKLIST.md section 2b.
 */
const { chromium } = require("playwright-core");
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

(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});

  /* 1. No account at all */
  for (const path of ["/home", "/people", "/payroll", "/settings", "/documents", "/approvals", "/pay"]) {
    const r = await get(path);
    ok(r.status >= 300 && r.status < 400 && /login/.test(r.headers.get("location") || ""), `anonymous ${path} → sign-in (${r.status})`);
  }
  for (const path of ["/api/export", "/api/export/me", "/api/csv/people", "/api/documents/doc_x", "/api/selfie/x", "/api/post-media/x", "/api/assistant"]) {
    const r = await get(path);
    ok([401, 403, 404, 405].includes(r.status), `anonymous ${path} → ${r.status}`);
  }
  for (const path of ["/api/v1/employees", "/api/v1/leave", "/api/v1/attendance"]) {
    const r1 = await get(path);
    const r2 = await get(path, null, { authorization: "Bearer hrp_fakeorg123_abcdef0123456789" });
    const r3 = await get(path, null, { authorization: "Bearer hrp_demo_abcdef0123456789" });
    ok(r1.status === 401 && r2.status === 401 && r3.status === 401, `API ${path} without/with fake key → ${r1.status}/${r2.status}/${r3.status}`);
  }
  {
    const r = await act("accessLink", ["emp_x"], null);
    ok(denied(r), `anonymous server action call → refused (${r.status})`);
  }

  /* 2. Forged session cookies */
  for (const c of ["hrp_session=fakeorg123.0000", "hrp_session=demo.0000000000000000", "hrp_session=../../etc.x", "hrp_session=demo"]) {
    const r = await get("/home", c);
    ok(r.status >= 300 && r.status < 400, `forged cookie ${c.slice(12)} → sign-in (${r.status})`);
  }
  {
    const r = await get("/calendar/fakeorg123.aaaaaaaaaaaaaaaaaaaaaaaa.ics");
    const r2 = await get("/api/calendar/fakeorg123.aaaaaaaaaaaaaaaaaaaaaaaa.ics");
    ok(r2.status === 404, `calendar feed with made-up company → ${r2.status}`);
    const r3 = await get("/invite/fakeorg123.aaaaaaaaaaaa");
    ok(r3.status < 500, `invite link with made-up company → ${r3.status}`);
    const r4 = await get("/verify/fakeorg123.aaaaaaaaaaaa");
    ok(r4.status < 500, `verify link with made-up company → ${r4.status}`);
  }

  /* 3. Signed in as a regular employee (E004), going after other people's data */
  const admin = await login(b, "E001");
  const emp = await login(b, "E004");
  const exp = await (await get("/api/export", admin.cookie)).json();
  const T = exp.tables;
  const me = T.employees.find((e) => e.code === "E004");
  const boss = T.employees.find((e) => e.code === "E001");
  ok(!!me && !!boss, "got ids from admin export");

  {
    const r = await get("/api/export", emp.cookie);
    ok(r.status === 403, `employee → full company export ${r.status}`);
    for (const k of ["people", "attendance", "expenses", "register", "bank", "24q"]) {
      const r2 = await get(`/api/csv/${k}?run=${T.payroll_runs?.[0]?.id ?? ""}`, emp.cookie);
      ok(r2.status === 403, `employee → /api/csv/${k} ${r2.status}`);
    }
    const leave = await (await get("/api/csv/leave", emp.cookie)).text();
    const otherNames = T.employees.filter((e) => e.id !== me.id).map((e) => e.name);
    ok(!otherNames.some((n) => leave.includes(n)), "employee leave CSV holds only their own rows");
    const mine = await (await get("/api/export/me", emp.cookie)).text();
    ok(!mine.includes(boss.email) || boss.id === me.managerId, "employee personal export has no one else's data");
  }
  {
    const slips = (T.payslips || []).filter((s) => s.employee_id !== me.id).slice(0, 5);
    let leaked = 0;
    for (const s of slips) {
      const r = await get(`/payroll/payslip/${s.id}`, emp.cookie);
      const html = r.status === 200 ? await r.text() : "";
      if (html.includes(String(Math.round(s.net)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")) || html.includes(String(s.net))) leaked++;
    }
    ok(slips.length > 0 && leaked === 0, `employee opens ${slips.length} other people's payslips by id → none shown`);
  }
  {
    const docs = (T.documents || []).filter((d) => d.employee_id && d.employee_id !== me.id).slice(0, 6);
    let leaked = 0;
    for (const d of docs) if ((await get(`/api/documents/${d.id}`, emp.cookie)).status === 200) leaked++;
    ok(docs.length > 0 && leaked === 0, `employee downloads ${docs.length} other people's documents by id → none`);
    const sel = (T.attendance || []).filter((a) => a.employee_id !== me.id && a.selfie).slice(0, 3);
    let s2 = 0;
    for (const a of sel) if ((await get(`/api/selfie/${a.id}`, emp.cookie)).status === 200) s2++;
    ok(s2 === 0, `employee opens ${sel.length} other people's clock-in selfies → none`);
  }
  {
    const sal = (T.salary_structures || []).find((s) => s.employee_id === boss.id);
    const html = await (await get(`/people/${boss.id}`, emp.cookie)).text();
    const n = sal ? Math.round(sal.annual_pay) : null;
    ok(
      !!n && !html.includes(n.toLocaleString("en-IN")) && !html.includes(n.toLocaleString("en-US")) && !html.includes(String(n)),
      "employee views the CEO's profile → no salary",
    );
  }

  /* 4. Employee calls admin-only server actions directly */
  const attempts = [
    ["accessLink", [boss.id]], // would be account takeover
    ["finalSettlement", [boss.id]],
    ["finalizePayroll", [T.payroll_runs?.[0]?.id ?? "run_x"]],
    ["deleteDepartment", [T.departments?.[0]?.id ?? "d"]],
    ["deleteOffice", [T.offices?.[0]?.id ?? "o"]],
    ["releaseCycle", ["cyc_x"]],
    ["resetDemo", []],
  ];
  for (const [name, args] of attempts) {
    const r = await act(name, args, emp.cookie);
    const leakedUrl = /\/invite\/demo\./.test(r.text);
    ok(denied(r) && !leakedUrl && !/"ok":true/.test(r.text), `employee calls ${name} → refused`);
  }
  for (const [name, form] of [
    ["createApiKey", { name: "pwn" }],
    ["updateCompany", { name: "Pwned Inc" }],
    ["updateEmployee", { id: boss.id, role: "employee", name: "x" }],
    ["addEmployee", { name: "Evil", email: "evil@x.com", role: "admin" }],
    ["savePayPrivacy", { managersSeePay: "on" }],
  ]) {
    const r = await act(name, [null, "$FORM"], emp.cookie, { form });
    ok(denied(r) && !/"ok":true/.test(r.text), `employee calls ${name} with a hand-made form → refused`);
  }
  {
    // Mass assignment: sneak role/compAccess/managerId into "my details".
    await act("saveMyDetails", [null, "$FORM"], emp.cookie, {
      form: { phone: "+91 90000 00000", role: "admin", compAccess: "true", payConfidential: "true", managerId: me.id },
    });
    const after = (await (await get("/api/export", admin.cookie)).json()).tables.employees.find((e) => e.id === me.id);
    ok(
      after.role === "employee" && !after.comp_access && after.manager_id === me.manager_id,
      "extra fields in 'my details' can't change role, pay access or manager",
    );
  }
  {
    // Field permissions: an employee editing their own profile can change phone, bio and skills only.
    const before = T.employees.find((e) => e.id === me.id);
    const r = await act("updateEmployee", [null, "$FORM"], emp.cookie, {
      form: { id: me.id, phone: "+91 90000 11111", title: "Chief Everything", role: "admin", compAccess: "on", privacy: "1", managerId: me.id, email: "pwn@x.com" },
    });
    const after = (await (await get("/api/export", admin.cookie)).json()).tables.employees.find((e) => e.id === me.id);
    ok(
      /"ok":true/.test(r.text) && after.phone === "+91 90000 11111" && after.title === before.title && after.role === before.role && !after.comp_access && after.manager_id === before.manager_id && after.email === before.email,
      "employee edits own profile with role, title, pay access, manager and email added → only the phone changes",
    );
  }
  {
    // Another owner's id and a status in a new expense or leave request are ignored.
    const amount = String(1000 + (Date.now() % 900));
    await act("submitExpense", [null, "$FORM"], emp.cookie, {
      form: { category: "meals", amount, currency: "INR", spentOn: new Date().toISOString().slice(0, 10), description: "Team lunch test", employeeId: boss.id, status: "approved", id: "exp_hijack" },
    });
    const ex = (await (await get("/api/export", admin.cookie)).json()).tables.expenses.find((e) => String(e.amount) === amount && e.description === "Team lunch test");
    ok(ex && ex.employee_id === me.id && ex.status === "pending" && ex.id !== "exp_hijack", "expense with someone else's id, 'approved' status and own id → filed as mine, pending");
    const type = (T.leave_types || [])[0];
    if (type) {
      const day = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
      await act("applyLeave", [null, "$FORM"], emp.cookie, {
        form: { leaveTypeId: type.id, startDate: day, endDate: day, reason: "Field test", employeeId: boss.id, status: "approved", step: "9" },
      });
      const lr = (await (await get("/api/export", admin.cookie)).json()).tables.leave_requests.find((l) => l.reason === "Field test");
      ok(!lr || (lr.employee_id === me.id && lr.status === "pending"), "leave with someone else's id and 'approved' status → mine and pending (or refused)");
    }
  }
  {
    // Never send fields the screen doesn't need: no secrets in any page, even for an admin.
    let leaked = [];
    for (const [who, path] of [[admin, "/people"], [admin, `/people/${boss.id}`], [admin, `/people/${me.id}`], [emp, `/people/${boss.id}`], [emp, "/home"], [admin, "/settings/integrations"], [emp, "/account"]]) {
      const html = await (await get(path, who.cookie)).text();
      for (const k of ["passwordHash", "password_hash", "totpSecret", "inviteToken", "emailToken", "calendarToken", "p256dh"]) if (html.includes(k)) leaked.push(`${path}:${k}`);
    }
    ok(!leaked.length, `no secret fields in page payloads${leaked.length ? " → " + leaked.join(", ") : ""}`);
    const bank = T.employees.find((e) => e.id === boss.id)?.bank_account;
    const theirPage = await (await get(`/people/${boss.id}`, emp.cookie)).text();
    ok(!bank || !theirPage.includes(bank), "employee viewing someone else's profile → no bank account number in the page");
    const ex = (await (await get("/api/export", admin.cookie)).json()).tables;
    const secretCols = ["totp_secret", "calendar_token", "email_token", "password_hash", "invite_token"].filter((k) => ex.employees.some((e) => k in e));
    ok(!secretCols.length && !(ex.api_keys || []).some((k) => "hash" in k) && !(ex.webhooks || []).some((w) => "secret" in w), `admin export leaves out two-step seeds, tokens, key hashes and webhook secrets${secretCols.length ? " → " + secretCols : ""}`);
  }
  {
    // Approve your own leave / cancel someone else's.
    const mine = (T.leave_requests || []).find((l) => l.employee_id === me.id && l.status === "pending");
    if (mine) {
      const r = await act("decide", ["leave", { id: mine.id, decision: "approved" }], emp.cookie);
      ok(/"ok":false/.test(r.text), "employee approves their own leave → refused");
    }
    const other = (T.leave_requests || []).find((l) => l.employee_id !== me.id && l.status === "pending");
    if (other) {
      const r = await act("cancelLeave", [other.id], emp.cookie);
      ok(/"ok":false/.test(r.text), "employee cancels someone else's leave → refused");
    }
  }

  /* 5. Cross-site request forgery: a real admin session, but the request comes from evil.example */
  {
    const r = await act("updateCompany", [null, "$FORM"], admin.cookie, { origin: "https://evil.example", form: { name: "CSRF Inc" } });
    const name = (await (await get("/api/export", admin.cookie)).json()).tables.org_settings[0].name;
    ok(name !== "CSRF Inc" && r.status >= 400, `server action from another site → blocked (${r.status})`);
  }

  /* 6. Stored XSS in a comment, opened by the admin */
  {
    const post = (T.announcements || [])[0];
    const payload = `<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>"><svg onload=window.__pwned=1>`;
    if (post) await act("addComment", [null, "$FORM"], emp.cookie, { form: { postId: post.id, body: payload } });
    let fired = false;
    admin.p.on("dialog", () => (fired = true));
    await admin.p.goto(base + "/feed", { waitUntil: "networkidle" });
    fired ||= await admin.p.evaluate(() => !!window.__pwned);
    ok(!!post && !fired, "script in a comment doesn't run for the admin");
  }

  /* 7. Search box injection */
  {
    const r = await get(`/people?q=${encodeURIComponent("' OR 1=1 --")}`, emp.cookie);
    ok(r.status === 200, `SQL-style search text → handled (${r.status})`);
  }

  /* 8. Files that must never be served */
  for (const path of [
    "/.env",
    "/.dev.vars",
    "/.git/config",
    "/wrangler.jsonc",
    "/package.json",
    "/next.config.ts",
    "/.open-next/worker.js",
    "/src/lib/auth.ts",
    "/api/documents/..%2F..%2Fetc%2Fpasswd",
  ]) {
    const r = await get(path, emp.cookie);
    const t = r.status === 200 ? await r.text() : "";
    ok(r.status !== 200 || !/(SECRET|TOKEN|\[core\]|"dependencies"|compatibility_date)/.test(t), `${path} → ${r.status}`);
  }
  {
    const html = await (await get("/", null)).text();
    const js = [...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]).slice(0, 3);
    let maps = 0;
    for (const j of js) if ((await get(j + ".map")).status === 200) maps++;
    ok(maps === 0, "no source maps served");
  }

  /* 9. Security headers */
  {
    const h = (await get("/", null)).headers;
    ok(
      /frame-ancestors 'none'|frame-ancestors 'self'/.test(h.get("content-security-policy") || "") || /DENY|SAMEORIGIN/.test(h.get("x-frame-options") || ""),
      "can't be framed (clickjacking)",
    );
    ok(h.get("x-content-type-options") === "nosniff", "nosniff");
    ok(!!h.get("referrer-policy"), "referrer policy");
    ok(!!h.get("content-security-policy"), "content security policy");
    ok(!/interest-cohort/.test(h.get("permissions-policy") || ""), "no dead permissions-policy features");
    ok(!h.get("x-powered-by"), "no x-powered-by");
  }

  /* 10. Sign out really ends the session */
  {
    const old = emp.cookie;
    const before = (await get("/home", old)).status;
    await act("signOut", ["$FORM"], old, { form: { x: "1" } });
    const r = await get("/home", old);
    ok(before === 200 && r.status >= 300 && r.status < 400, `old cookie after sign-out → sign-in (${before} then ${r.status})`);
  }

  /* 11. Password guessing gets locked */
  {
    const p = await (await b.newContext()).newPage();
    let locked = false;
    for (let i = 0; i < 12 && !locked; i++) {
      await p.goto(base + "/login", { waitUntil: "networkidle" });
      const email = await p.$("input[type=email], input[name=email]");
      if (!email) break;
      await email.fill("ceo@example.com");
      const pw = await p.$("input[type=password]");
      if (pw) await pw.fill("wrong-password-" + i);
      await p.keyboard.press("Enter");
      await p.waitForTimeout(1200);
      if (!pw) {
        const pw2 = await p.$("input[type=password]");
        if (pw2) {
          await pw2.fill("wrong-" + i);
          await p.keyboard.press("Enter");
          await p.waitForTimeout(1200);
        }
      }
      locked = /too many|try again in|locked/i.test(await p.textContent("body"));
    }
    ok(locked, "repeated wrong passwords → locked out");
  }

  const fails = results.filter(([c]) => !c);
  console.log(`\n${results.length - fails.length}/${results.length} passed`);
  await b.close();
  process.exit(fails.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
