/**
 * content-visibility: auto skips layout for sections off screen. Check the
 * things it can break still work: links to a section, find-in-page, keyboard
 * focus, and the scrollbar not jumping.
 *   CHROME=/path/to/chrome node scripts/checks/content-visibility.cjs
 */
const { chromium } = require("playwright-core");
const { base, ok, results } = require("./harness.cjs");
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });

  await p.goto(base + "/", { waitUntil: "networkidle" });
  const n = await p.$$eval(".cv-auto", (els) => els.length);
  const firstScreen = await p.$$eval(".cv-auto", (els) => els.filter((e) => e.getBoundingClientRect().top < innerHeight).length);
  ok(n >= 4 && firstScreen === 0, `landing: ${n} long sections skip layout, none on the first screen`);

  // A link to a section lands on it.
  await p.goto(base + "/#try", { waitUntil: "networkidle" });
  await p.waitForTimeout(600);
  const top = await p.$eval("#try", (e) => Math.round(e.getBoundingClientRect().top));
  ok(Math.abs(top) < 80, `link to #try lands on the section (top ${top}px)`);

  // Find-in-page reaches text inside a skipped section (the last FAQ answer).
  await p.goto(base + "/", { waitUntil: "networkidle" });
  const phrase = await p.$eval("section[aria-labelledby=faq] h3, section[aria-labelledby=faq] summary", (e) => e.textContent.trim().replace(/[^A-Za-z ]+$/, "").slice(0, 18));
  const found = await p.evaluate((q) => window.find(q, false, false, true), phrase);
  ok(found, `find-in-page finds "${phrase}" in a skipped section`);

  // Keyboard focus reaches a link inside a skipped section and scrolls it into view.
  await p.goto(base + "/", { waitUntil: "networkidle" });
  const focused = await p.evaluate(() => {
    const link = document.querySelector(".cv-auto:last-of-type a, .cv-auto a");
    link.focus();
    const r = link.getBoundingClientRect();
    return document.activeElement === link && r.top >= 0 && r.bottom <= innerHeight;
  });
  ok(focused, "keyboard focus reaches a link in a skipped section and brings it into view");

  // The scrollbar doesn't jump much as sections render in.
  await p.goto(base + "/", { waitUntil: "networkidle" });
  const h0 = await p.evaluate(() => document.documentElement.scrollHeight);
  for (let i = 0; i < 30; i++) await p.mouse.wheel(0, 400);
  await p.waitForTimeout(500);
  const h1 = await p.evaluate(() => document.documentElement.scrollHeight);
  const jump = Math.abs(h1 - h0) / h0;
  ok(jump < 0.25, `page height before and after scrolling differs by ${(jump * 100).toFixed(0)}% (scrollbar stays steady)`);

  await b.close();
  const failed = results.filter(([c]) => !c).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
