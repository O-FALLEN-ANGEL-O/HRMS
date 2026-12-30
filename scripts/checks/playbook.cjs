/**
 * Design playbook checks on a local build:
 * - dialogs are bottom sheets on phones (full width, at the bottom, grab bar,
 *   drag down closes, Save row sticks) and centred dialogs on computers
 * - pricing cards list only what each plan adds, with one recommended plan
 *   and a full comparison table
 * - deleting shows Undo, Undo puts it back, and nobody else can undo it
 *   CHROME=/path/to/chrome node scripts/checks/playbook.cjs
 */
const { chromium } = require("playwright-core");
const { base, ok, results, login, get, act } = require("./harness.cjs");

const result = (r) => {
  const m = r.text.match(/^\d+:(\{"ok".*\})$/m);
  return m ? JSON.parse(m[1]) : { ok: false, error: r.text.slice(0, 120) };
};

(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const A = await login(b, "E001");
  const cookies = (await A.ctx.cookies()).filter((c) => c.name === "hrp_session");

  // ── Bottom sheet on a phone ──
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await ctx.addCookies(cookies);
    const p = await ctx.newPage();
    // A centred form dialog (filing an expense); side panels are full screens on phones already.
    await p.goto(base + "/expenses", { waitUntil: "networkidle" });
    await p.click('button:has-text("File an expense")');
    await p.waitForSelector("[data-sheet]");
    await p.waitForTimeout(400);
    const box = await p.$eval("[data-sheet]", (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, bottom: r.bottom, w: innerWidth, h: innerHeight, radius: getComputedStyle(el).borderTopLeftRadius };
    });
    ok(Math.abs(box.left) < 1 && Math.abs(box.right - box.w) < 1 && Math.abs(box.bottom - box.h) < 2, `phone: the dialog is a full-width sheet at the bottom (${JSON.stringify(box)})`);
    ok(parseFloat(box.radius) >= 16, `phone: the sheet has rounded top corners (${box.radius})`);
    const sticky = await p.$eval("[data-sheet-body] form .flex:has(> button[type=submit])", (el) => getComputedStyle(el).position);
    ok(sticky === "sticky", `phone: the Save row sticks to the bottom of the sheet (${sticky})`);
    const handle = await p.$("[data-sheet] > div[aria-hidden]");
    const hb = await handle.boundingBox();
    await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await p.mouse.down();
    await p.mouse.move(hb.x + hb.width / 2, hb.y + 40, { steps: 4 });
    await p.mouse.up();
    await p.waitForTimeout(400);
    ok(!!(await p.$("[data-sheet]")), "phone: a short drag springs back and keeps the sheet open");
    await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await p.mouse.down();
    await p.mouse.move(hb.x + hb.width / 2, hb.y + 200, { steps: 8 });
    await p.mouse.up();
    await p.waitForTimeout(600);
    ok(!(await p.$("[data-sheet]")), "phone: dragging the grab bar down closes the sheet");
    await ctx.close();
  }
  // ── Centred dialog on a computer ──
  {
    const p = A.p;
    await p.setViewportSize({ width: 1280, height: 900 });
    await p.goto(base + "/expenses", { waitUntil: "networkidle" });
    await p.click('button:has-text("File an expense")');
    await p.waitForSelector("[data-sheet]");
    await p.waitForTimeout(400);
    const c = await p.$eval("[data-sheet]", (el) => {
      const r = el.getBoundingClientRect();
      return { mid: (r.left + r.right) / 2, w: innerWidth, width: r.width, grab: getComputedStyle(el.firstElementChild).display };
    });
    ok(Math.abs(c.mid - c.w / 2) < 2 && c.width <= 520 && c.grab === "none", `computer: a centred dialog with no grab bar (${JSON.stringify(c)})`);
    await p.keyboard.press("Escape");
  }

  // ── Pricing cards ──
  {
    const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
    await p.goto(base + "/pricing", { waitUntil: "networkidle" });
    const cards = await p.$$eval("section[aria-label] article", (els) => els.map((e) => e.innerText));
    ok(cards.length === 3, "pricing: three plans");
    const bullets = await p.$$eval("section[aria-label] article ul li", (els) => els.map((e) => e.textContent.trim()));
    ok(!bullets.some((x) => /^Everything in/.test(x)), "pricing: no card repeats the plan before it as a bullet");
    ok(cards.filter((c) => /Recommended/.test(c)).length === 1, "pricing: exactly one recommended plan");
    const rows = await p.$$eval("#compare ~ div table tbody tr", (els) => els.length);
    ok(rows >= 8, `pricing: a full comparison table (${rows} rows)`);
    await p.close();
  }

  // ── Undo after delete ──
  {
    const p = A.p;
    await p.goto(base + "/settings/time-off", { waitUntil: "networkidle" });
    const before = (await (await get("/api/export", A.cookie)).json()).tables.holidays;
    const del = await p.$(`button[aria-label^="Remove this holiday"]`);
    ok(!!del, "settings: holidays have a delete button");
    p.once("dialog", () => ok(false, "no 'Are you sure?' box"));
    await del.click();
    await p.waitForSelector('[data-sonner-toast] button:has-text("Undo")', { timeout: 15000 });
    let now = (await (await get("/api/export", A.cookie)).json()).tables.holidays;
    ok(now.length === before.length - 1, "delete happens straight away, with Undo in the toast");
    const deleted = before.find((x) => !now.some((y) => y.id === x.id));
    await p.click('[data-sonner-toast] button:has-text("Undo")');
    await p.waitForTimeout(2500);
    now = (await (await get("/api/export", A.cookie)).json()).tables.holidays;
    const back = now.find((h) => h.id === deleted.id);
    ok(now.length === before.length && back && back.name === deleted.name && back.date === deleted.date, "Undo puts the holiday back, same id and details");

    // Someone else can't undo my delete, and the same Undo can't run twice.
    const H = await login(b, "E002");
    const r1 = result(await act("deletePolicy", [(await (await get("/api/export", A.cookie)).json()).tables.policies[0].id], A.cookie));
    ok(r1.ok && r1.data?.undo, "deleting a policy returns an undo id");
    const stranger = result(await act("undoDelete", [r1.data.undo], H.cookie));
    ok(!stranger.ok, "another person can't undo it");
    const mine = result(await act("undoDelete", [r1.data.undo], A.cookie));
    ok(mine.ok, "the person who deleted it can");
    const twice = result(await act("undoDelete", [r1.data.undo], A.cookie));
    ok(!twice.ok, "the same Undo can't run twice");
    const forged = result(await act("undoDelete", ["trash_' OR 1=1 --"], A.cookie));
    ok(!forged.ok, "a made-up undo id is refused");
  }

  await b.close();
  const failed = results.filter(([c]) => !c).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
