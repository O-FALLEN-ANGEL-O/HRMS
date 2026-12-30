/**
 * Container queries: the same card must look right at 250, 400 and 800 px (and shrink in a 160 px slot),
 * whatever the screen size. Copies a real KPI tile (home) and a stat (payroll)
 * into boxes of each width on a wide screen, checks nothing overflows, the
 * number stays on one line from 400 px, and the type grows with the box.
 * Saves drill-free screenshots to /tmp/cards-*.png.
 *   CHROME=/path/to/chrome node scripts/checks/cards.cjs
 */
const { chromium } = require("playwright-core");
const { base, ok, results, login } = require("./harness.cjs");

async function measure(p, path, selector, valueSel, name) {
  await p.goto(base + path, { waitUntil: "networkidle" });
  await p.waitForTimeout(1500); // numbers finish rolling
  const out = await p.evaluate(
    ({ selector, valueSel }) => {
      const src = document.querySelector(selector);
      if (!src) return null;
      const stage = document.createElement("div");
      stage.id = "card-stage";
      stage.style.cssText = "position:absolute;left:0;top:0;z-index:9999;background:var(--color-surface,#fff);padding:16px;display:flex;flex-direction:column;gap:16px";
      document.body.append(stage);
      return [160, 250, 400, 800].map((w) => {
        const box = document.createElement("div");
        box.className = "panel";
        box.style.width = w + "px";
        box.append(src.cloneNode(true));
        stage.append(box);
        const card = box.firstElementChild;
        const v = box.querySelector(valueSel);
        const fs = parseFloat(getComputedStyle(v).fontSize);
        const lh = parseFloat(getComputedStyle(v).lineHeight) || fs * 1.2;
        return { w, overflow: card.scrollWidth - card.clientWidth, font: fs, lines: Math.round(v.getBoundingClientRect().height / lh) };
      });
    },
    { selector, valueSel },
  );
  if (!out) return ok(false, `${name}: card not found on ${path}`);
  const stage = await p.$("#card-stage");
  await stage.screenshot({ path: `/tmp/cards-${name}.png` });
  for (const r of out) ok(r.overflow <= 1, `${name} at ${r.w}px: nothing overflows (font ${r.font}px, ${r.lines} line${r.lines === 1 ? "" : "s"})`);
  ok(out[0].font <= out[1].font && out[1].font <= out[2].font, `${name}: type never shrinks as its box grows (${out.map((r) => r.font).join(" → ")}px)`);
  ok(out[0].font < out[3].font, `${name}: smaller type in a 160px slot than at 800px (${out[0].font} vs ${out[3].font}px)`);
  ok(out[2].lines <= 1 && out[3].lines <= 1, `${name}: the number stays on one line at 400 and 800px`);
}

(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const A = await login(b, "E001");
  await A.p.setViewportSize({ width: 1440, height: 1000 });
  await measure(A.p, "/home", "[data-kpi]", ".font-display", "kpi-tile");
  await measure(A.p, "/payroll", "[data-stat]", ".font-display", "stat");
  await b.close();
  const failed = results.filter(([c]) => !c).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
