/**
 * Request time budget, end to end. Start the local build with a tiny budget:
 *   npx wrangler dev -c wrangler.localtest.jsonc --port 8787 --var REQUEST_BUDGET_MS:1
 * then: CHROME=/path/to/chrome node scripts/checks/deadline.cjs <session cookie>
 * A save gets the plain "took too long" error, nothing is written, and the
 * reply comes back quickly instead of hanging.
 */
const { base, act, ok, results } = require("./harness.cjs");
(async () => {
  const cookie = process.argv[2];
  const t0 = Date.now();
  const r = await act("updatePolicy", [null, "$FORM"], cookie, { form: { title: "Budget test policy", body: "x".repeat(60) } });
  const took = Date.now() - t0;
  ok(/took too long, so we stopped it/.test(r.text), `a save with no time left gets the clear error (${took} ms)`);
  ok(took < 5000, "the reply comes back quickly");
  const failed = results.filter(([c]) => !c).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
