/**
 * 400% zoom: a 1280px-wide window at 400% is the same as a 320px-wide one.
 * Opens the main pages at 320 × 256 CSS px (WCAG 1.4.10 Reflow) and reports
 * anything that scrolls sideways or is cut off. Tables, maps and code may
 * scroll inside their own box; the page itself may not.
 *   CHROME=/path/to/chrome node scripts/checks/zoom.cjs
 */
const { chromium } = require("playwright-core");
const { base, ok, results, login } = require("./harness.cjs");

const PUBLIC = ["/", "/login", "/signup", "/pricing", "/features", "/help", "/support", "/refunds", "/privacy"];
const APP = ["/home", "/time-off", "/expenses", "/attendance", "/people", "/approvals", "/payslips", "/account", "/settings", "/settings/billing", "/documents", "/feed"];

async function check(page, path) {
  await page.goto(base + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const sideways = document.documentElement.scrollWidth - vw;
    // Things wider than the screen that aren't inside their own scrolling box.
    const scrollsItself = (el) => {
      for (let p = el; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if ((o === "auto" || o === "scroll") && p.scrollWidth > p.clientWidth) return true;
        if (p.matches("table, pre, code, [data-allow-scroll], svg, canvas, iframe, video")) return true;
      }
      return false;
    };
    const cut = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
      if (el.closest("[aria-hidden=true], .sr-only, [hidden]")) continue;
      if ((r.right > vw + 1 || r.left < -1) && !scrollsItself(el) && getComputedStyle(el).position !== "fixed") {
        const label = (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
        cut.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""} "${label}" (${Math.round(r.left)}–${Math.round(r.right)})`);
      }
      if (cut.length > 6) break;
    }
    return { sideways, cut };
  });
}

(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await b.newContext({ viewport: { width: 320, height: 256 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  for (const path of PUBLIC) {
    const r = await check(p, path);
    ok(r.sideways <= 1 && !r.cut.length, `${path}${r.sideways > 1 ? ` scrolls sideways by ${r.sideways}px` : ""}${r.cut.length ? " cut off: " + r.cut.join("; ") : ""}`);
  }
  const A = await login(b, "E001");
  await ctx.addCookies((await A.ctx.cookies()).filter((c) => c.name === "hrp_session"));
  for (const path of APP) {
    const r = await check(p, path);
    ok(r.sideways <= 1 && !r.cut.length, `${path}${r.sideways > 1 ? ` scrolls sideways by ${r.sideways}px` : ""}${r.cut.length ? " cut off: " + r.cut.join("; ") : ""}`);
  }
  await b.close();
  const failed = results.filter(([c]) => !c).length;
  console.log(`\n${results.length - failed}/${results.length} pages pass at 320px (400% zoom)`);
  process.exit(failed ? 1 : 0);
})();
