/**
 * Phones zoom into any field under 16px when it's tapped. Opens the busiest
 * forms at an iPhone size and checks every visible text field is 16px or more.
 *   CHROME=/path/to/chrome node scripts/checks/phone-fields.cjs
 */
const { chromium, devices } = require("playwright-core");
const { base, ok, results, login } = require("./harness.cjs");
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await b.newContext({ ...devices["iPhone 13"] });
  const p = await ctx.newPage();
  const small = async (path) => {
    await p.goto(base + path, { waitUntil: "networkidle" });
    return p.evaluate(() =>
      [...document.querySelectorAll("input, textarea, select")]
        .filter((el) => el.offsetParent && !["checkbox", "radio", "range", "file", "color", "hidden", "submit", "button"].includes(el.type))
        .map((el) => [el.name || el.id || el.type, parseFloat(getComputedStyle(el).fontSize)])
        .filter(([, s]) => s < 16),
    );
  };
  for (const path of ["/login", "/signup", "/support"]) {
    const s = await small(path);
    ok(!s.length, `${path}: every field ≥16px on a phone${s.length ? " → " + JSON.stringify(s) : ""}`);
  }
  const A = await login(b, "E004");
  await ctx.addCookies((await A.ctx.cookies()).filter((c) => c.name === "hrp_session"));
  for (const path of ["/account", "/expenses", "/leave"]) {
    const s = await small(path);
    ok(!s.length, `${path}: every field ≥16px on a phone${s.length ? " → " + JSON.stringify(s) : ""}`);
  }
  await b.close();
  const failed = results.filter(([c]) => !c).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
