/**
 * Rendering time of the long public pages, with the CPU slowed 4× like a
 * mid-range phone. Reports style + layout + paint time for the first load
 * and for one full re-layout (the window changing width), median of 5 runs.
 *   CHROME=/path/to/chrome node scripts/checks/render-time.cjs [label]
 */
const { chromium } = require("playwright-core");
const base = process.env.BASE || "http://localhost:8787";
const PAGES = ["/", "/features", "/features/payroll", "/help", "/privacy", "/changelog"];

const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];

(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const rows = [];
  for (const path of PAGES) {
    const load = [];
    const relayout = [];
    for (let i = 0; i < 5; i++) {
      const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
      const p = await ctx.newPage();
      const cdp = await ctx.newCDPSession(p);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await cdp.send("Performance.enable");
      await p.goto(base + path, { waitUntil: "load" });
      await p.waitForTimeout(800);
      const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
      load.push((m.RecalcStyleDuration + m.LayoutDuration) * 1000);
      relayout.push(
        await p.evaluate(async () => {
          const t = performance.now();
          document.documentElement.style.width = "360px";
          void document.body.offsetHeight; // force style + layout of the whole page
          document.documentElement.style.width = "";
          void document.body.offsetHeight;
          return performance.now() - t;
        }),
      );
      await ctx.close();
    }
    rows.push({ path, load: median(load).toFixed(1), relayout: median(relayout).toFixed(1) });
  }
  await b.close();
  console.log(`\n${process.argv[2] || "result"} (ms, CPU ×4, median of 5)`);
  console.log("page".padEnd(20), "style+layout at load".padEnd(22), "full re-layout");
  for (const r of rows) console.log(r.path.padEnd(20), r.load.padEnd(22), r.relayout);
})();
