/**
 * Long tasks while scrolling the busiest pages (CPU slowed 4× like a mid-range
 * phone). Any main-thread task over 50 ms during the scroll makes scrolling
 * stutter. Also lists long tasks in the first seconds after load.
 *   CHROME=/path/to/chrome node scripts/checks/long-tasks.cjs [label]
 */
const { chromium } = require("playwright-core");
const { base, login } = require("./harness.cjs");
const PAGES = ["/home", "/people", "/feed", "/time-off", "/payroll"];

(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const A = await login(b, "E001");
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.addCookies((await A.ctx.cookies()).filter((c) => c.name === "hrp_session"));
  await ctx.addInitScript(() => {
    window.__long = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) window.__long.push({ at: Math.round(e.startTime), ms: Math.round(e.duration) });
    }).observe({ type: "longtask", buffered: true });
  });
  console.log(`\n${process.argv[2] || "result"}: long tasks (>50 ms), CPU ×4`);
  let worstScroll = 0;
  for (const path of PAGES) {
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await p.goto(base + path, { waitUntil: "load" });
    await p.waitForTimeout(3000);
    const afterLoad = await p.evaluate(() => window.__long.splice(0));
    // Scroll to the bottom and back in small steps, like a thumb.
    for (let i = 0; i < 24; i++) {
      await p.mouse.wheel(0, 350);
      await p.waitForTimeout(60);
    }
    for (let i = 0; i < 24; i++) {
      await p.mouse.wheel(0, -350);
      await p.waitForTimeout(60);
    }
    await p.waitForTimeout(500);
    const scrolling = await p.evaluate(() => window.__long.splice(0));
    const worst = Math.max(0, ...scrolling.map((x) => x.ms));
    worstScroll = Math.max(worstScroll, worst);
    console.log(
      path.padEnd(10),
      `after load: ${afterLoad.length} (${afterLoad.map((x) => x.ms).join(", ") || "–"} ms)`.padEnd(48),
      `while scrolling: ${scrolling.length}${scrolling.length ? ` (worst ${worst} ms)` : ""}`,
    );
    await p.close();
  }
  await b.close();
  console.log(`worst task while scrolling: ${worstScroll} ms`);
})();
