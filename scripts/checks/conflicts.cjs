/**
 * Two people editing the same record at once: nobody's work may disappear silently.
 * For profiles, policies, templates and company settings:
 *   A and B open version v. A saves. B's save with v is refused with A's values shown.
 *   B saves again with the new version and wins on purpose. Two saves at the same
 *   instant: exactly one lands. Then the same in the browser: the typed text stays.
 *
 * Local build with the demo company only:
 *   CHROME=/path/to/chrome node scripts/checks/conflicts.cjs
 */
const { chromium } = require("playwright-core");
const { base, ok, results, login, get, act } = require("./harness.cjs");

const result = (r) => {
  const m = r.text.match(/^\d+:(\{"ok".*\})$/m);
  return m ? JSON.parse(m[1]) : { ok: false, error: "no result", raw: r.text.slice(0, 200) };
};
const save = async (who, action, form) => result(await act(action, [null, "$FORM"], who.cookie, { form }));
const tables = async (who) => (await (await get("/api/export", who.cookie)).json()).tables;

(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const A = await login(b, "E001"); // admin
  const B = await login(b, "E002"); // HR (admin for company settings below)
  let T = await tables(A);

  const cases = [
    {
      what: "policy",
      action: "updatePolicy",
      row: () => T.policies[0],
      form: (r, v, text) => ({ id: r.id, version: String(v), title: text, body: r.body }),
      field: "title",
    },
    {
      what: "template",
      action: "saveTemplate",
      row: () => T.document_templates[0],
      form: (r, v, text) => ({ id: r.id, version: String(v), name: text, kind: r.kind, body: r.body }),
      field: "name",
    },
    {
      what: "profile",
      action: "updateEmployee",
      row: () => T.employees.find((e) => e.code === "E010") || T.employees[5],
      form: (r, v, text) => ({ id: r.id, version: String(v), title: text }),
      field: "title",
    },
  ];

  for (const c of cases) {
    const r = c.row();
    const v = r.version;
    ok(typeof v === "number", `${c.what}: has a version (${v})`);
    const a = await save(A, c.action, c.form(r, v, `A ${c.what} ${Date.now() % 1e5}`));
    ok(a.ok, `${c.what}: A saves version ${v}`);
    const typedByB = `B ${c.what} ${Date.now() % 1e5}`;
    const bFirst = await save(B, c.action, c.form(r, v, typedByB));
    ok(!bFirst.ok && bFirst.conflict && bFirst.conflict.version === v + 1, `${c.what}: B saving the old version is refused and told the new one (${bFirst.conflict?.version})`);
    ok(bFirst.conflict && /^A /.test(bFirst.conflict.theirs[c.field] || ""), `${c.what}: B is shown A's saved ${c.field}`);
    T = await tables(A);
    ok(/^A /.test(c.row()[c.field === "name" ? "name" : c.field]), `${c.what}: A's save is still there (nothing lost silently)`);
    const bAgain = await save(B, c.action, c.form(r, bFirst.conflict?.version ?? v + 1, typedByB));
    ok(bAgain.ok, `${c.what}: B saves again with the new version and keeps theirs on purpose`);
    T = await tables(A);
    ok(c.row()[c.field] === typedByB && c.row().version === v + 2, `${c.what}: B's text is saved, version ${c.row().version}`);

    // Two saves at the same instant from the same version: exactly one lands.
    const now = c.row();
    const both = await Promise.all([save(A, c.action, c.form(now, now.version, "A race")), save(B, c.action, c.form(now, now.version, "B race"))]);
    ok(both.filter((x) => x.ok).length === 1 && both.filter((x) => x.conflict).length === 1, `${c.what}: two saves at once → one lands, one gets a conflict`);
    T = await tables(A);
  }

  // Company settings (admins only): A and B both admins? B is HR, so use a second admin session.
  {
    const A2 = await login(b, "E001");
    const org = T.org_settings[0];
    const f = JSON.parse(org.features || "{}");
    const form = (v, name) => ({
      version: String(v),
      name,
      currency: org.currency,
      timezone: org.timezone,
      locale: org.locale,
      language: org.language,
      weekStart: String(org.week_start),
      ...(f.shifts ? { shifts: "on" } : {}),
      ...(f.documents !== false ? { documents: "on" } : {}),
      ...(f.timesheets !== false ? { timesheets: "on" } : {}),
      ...(f.learning !== false ? { learning: "on" } : {}),
    });
    const a = await save(A, "updateCompany", form(org.version, org.name + " Ltd"));
    const b2 = await save(A2, "updateCompany", form(org.version, org.name + " Pvt"));
    ok(a.ok && !b2.ok && b2.conflict?.theirs.name === org.name + " Ltd", "company: the second admin's stale save is refused and shown the first one's name");
    const back = await save(A2, "updateCompany", form(b2.conflict?.version ?? org.version + 1, org.name));
    ok(back.ok, "company: saving again with the new version works (name put back)");
    await A2.ctx.close();
  }

  // In the browser: A has the profile form open, B saves meanwhile, A presses Save.
  {
    T = await tables(A);
    const target = T.employees.find((e) => e.code === "E010") || T.employees[5];
    const p = A.p;
    await p.goto(`${base}/people/${target.id}`, { waitUntil: "networkidle" });
    await p.click('button:has-text("Edit")');
    await p.fill("#title", "Typed by A in the browser");
    const meanwhile = await save(B, "updateEmployee", { id: target.id, version: String(target.version), title: "Saved by B meanwhile" });
    ok(meanwhile.ok, "browser: B saves while A has the form open");
    await p.click('[role=dialog] button[type=submit]');
    await p.waitForSelector('[data-testid=conflict]', { timeout: 30000 });
    const kept = await p.inputValue("#title");
    const shown = await p.textContent('[data-testid=conflict]');
    ok(kept === "Typed by A in the browser", "browser: what A typed is still in the field");
    ok(/Saved by B meanwhile/.test(shown) && /Their saved version/.test(shown), "browser: the dialog shows B's saved title");
    await p.click('[role=dialog] button[type=submit]');
    await p.waitForFunction(() => !document.querySelector("[role=dialog]"), null, { timeout: 15000 });
    T = await tables(A);
    ok(T.employees.find((e) => e.id === target.id).title === "Typed by A in the browser", "browser: pressing Save again keeps A's version on purpose");
  }

  await b.close();
  const failed = results.filter(([c]) => !c).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
