/**
 * Off-token colours: lists raw hex colours in components and pages, which
 * should use the tokens from DESIGN.md instead. Pages that must work without
 * the app's CSS (the global error page, static error pages) and artwork
 * (logo, mascot, error worlds, social images) and the scheme swatches in the
 * theme picker (they preview other schemes) are allowed.
 *   node scripts/checks/tokens.cjs
 */
const fs = require("fs");
const path = require("path");
const ALLOW = /(global-error|error-world|mascot|logo|opengraph|twitter-image|icon|apple-icon|layout\.tsx|screen-guard|busy|theme-toggle)/;
const hits = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.tsx$/.test(f.name) && !ALLOW.test(p))
      fs.readFileSync(p, "utf8").split("\n").forEach((line, i) => {
        for (const m of line.matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![\w-])/g)) hits.push(`${p}:${i + 1} ${m[0]}`);
      });
  }
})(path.join(__dirname, "../../src"));
console.log(hits.length ? hits.join("\n") : "no raw colours outside the allowed files");
process.exit(hits.length ? 1 : 0);
