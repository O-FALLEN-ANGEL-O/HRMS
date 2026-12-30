#!/usr/bin/env node
/**
 * Restore drill: prove we can get data back from a chosen minute, into a NEW
 * copy, without touching the live databases. Times each step and writes a
 * report to drill/REPORT.md. Run from the repo root on your own computer:
 *
 *   node scripts/restore-drill.mjs <company-id> <time>
 *   node scripts/restore-drill.mjs org_ab12cd 2026-12-30T10:15:00Z
 *
 * Needs: Node 22.18+, `npx wrangler login` (or CLOUDFLARE_API_TOKEN) and the
 * Cloudflare CLI `cf` 1.2+ (`npm i -g cf`, then `cf login`).
 *
 * Part 1, a company's database (Durable Object): `cf durable-objects export`
 *   with --timestamp downloads a read-only snapshot of that minute into a new
 *   .sqlite file. The live object is only read.
 * Part 2, the shared control database (D1): Time Travel only restores in place,
 *   so we copy hrplus into a new database (hrplus-drill), change the copy, and
 *   restore the COPY to the minute before the change. hrplus is only exported.
 *
 * It never runs a restore against hrplus or a live company. Delete the copy
 * afterwards with `npx wrangler d1 delete hrplus-drill`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const LIVE_D1 = "hrplus";
const COPY_D1 = "hrplus-drill";
const WORKER = "hr-plus";
const CLASS = "OrgDatabase";

const [orgId, at] = process.argv.slice(2);
if (!orgId || !at || Number.isNaN(Date.parse(at))) {
  console.error("Usage: node scripts/restore-drill.mjs <company-id> <time, e.g. 2026-12-30T10:15:00Z>");
  process.exit(1);
}
if (Date.now() - Date.parse(at) > 30 * 86400_000) {
  console.error("That time is more than 30 days ago; snapshots only reach back 30 days (7 for D1 on the Free plan).");
  process.exit(1);
}

const win = process.platform === "win32";
const sh = (cmd, args) => execFileSync(win ? `${cmd}.cmd` : cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
/** For steps that ask "are you sure?": you answer in the terminal. */
const ask = (cmd, args) => execFileSync(win ? `${cmd}.cmd` : cmd, args, { stdio: "inherit" });
const timed = (label, fn) => {
  const t = Date.now();
  const out = fn();
  const s = ((Date.now() - t) / 1000).toFixed(1);
  console.log(`✓ ${label} (${s}s)`);
  steps.push([label, s]);
  return out;
};
const steps = [];
mkdirSync("drill", { recursive: true });
const started = Date.now();

// ── Part 1: one company's data as it was at that minute, into a new file ──
const file = `drill/${orgId}-${at.replace(/[^0-9TZ]/g, "")}.sqlite`;
timed(`Export company ${orgId} as of ${at} into ${file}`, () =>
  sh("cf", ["durable-objects", "export", "--worker", WORKER, "--class", CLASS, "--name", orgId, "--timestamp", at, "--output", file]),
);
if (!existsSync(file) || statSync(file).size === 0) throw new Error("The export produced no file.");
const db = new DatabaseSync(file, { readOnly: true });
const integrity = db.prepare("PRAGMA integrity_check").get();
const count = (t) => {
  try {
    return db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n;
  } catch {
    return "–";
  }
};
const counts = Object.fromEntries(["employees", "leave_requests", "expenses", "payroll_runs", "payslips", "documents", "audit_log"].map((t) => [t, count(t)]));
let latest = "–";
try {
  latest = db.prepare("SELECT max(created_at) AS m FROM audit_log").get().m ?? "–";
} catch {}
db.close();
console.log("  integrity:", Object.values(integrity)[0], " rows:", counts, " newest audit entry:", latest);
if (latest !== "–" && Date.parse(latest) > Date.parse(at) + 60_000) throw new Error("The snapshot has entries after the chosen minute; it isn't from that time.");

// ── Part 2: the shared control database, restored on a copy only ──
if (COPY_D1 === LIVE_D1) throw new Error("Refusing to restore the live database.");
const sql = "drill/control-now.sql";
timed(`Export ${LIVE_D1} (read only)`, () => sh("npx", ["wrangler", "d1", "export", LIVE_D1, "--remote", "--output", sql]));
const list = sh("npx", ["wrangler", "d1", "list", "--json"]);
if (!JSON.parse(list).some((d) => d.name === COPY_D1)) timed(`Create the copy ${COPY_D1}`, () => sh("npx", ["wrangler", "d1", "create", COPY_D1]));
timed(`Load the export into ${COPY_D1}`, () => ask("npx", ["wrangler", "d1", "execute", COPY_D1, "--remote", "--file", sql]));
const before = timed("Note the copy's current minute (bookmark)", () => sh("npx", ["wrangler", "d1", "time-travel", "info", COPY_D1, "--json"]));
const bookmark = JSON.parse(before).bookmark;
timed("Make a change on the copy (a marker table)", () =>
  ask("npx", ["wrangler", "d1", "execute", COPY_D1, "--remote", "--command", `CREATE TABLE drill_marker (at TEXT); INSERT INTO drill_marker VALUES ('${new Date().toISOString()}')`]),
);
console.log(`  Wrangler will ask you to confirm restoring ${COPY_D1} (the copy). Answer y.`);
timed(`Restore the copy to before the change`, () => ask("npx", ["wrangler", "d1", "time-travel", "restore", COPY_D1, "--bookmark", bookmark]));
const check = sh("npx", ["wrangler", "d1", "execute", COPY_D1, "--remote", "--json", "--command", "SELECT count(*) AS n FROM sqlite_master WHERE name = 'drill_marker'"]);
const gone = JSON.parse(check)[0].results[0].n === 0;
const orgs = JSON.parse(sh("npx", ["wrangler", "d1", "execute", COPY_D1, "--remote", "--json", "--command", "SELECT count(*) AS n FROM orgs"]))[0].results[0].n;
console.log(`  marker gone after restore: ${gone}; companies in the copy: ${orgs}`);
if (!gone) throw new Error("The copy still has the marker; the restore didn't work.");

const total = ((Date.now() - started) / 1000).toFixed(0);
const report = `# Restore drill, ${new Date().toISOString()}

Chosen minute: ${at}. Company: ${orgId}. Live databases were only read.

| Step | Seconds |
| --- | --- |
${steps.map(([l, s]) => `| ${l} | ${s} |`).join("\n")}
| **Total** | **${total}** |

Company snapshot: \`${file}\`, integrity ${Object.values(integrity)[0]}, rows ${JSON.stringify(counts)}, newest audit entry ${latest}.
Control database: copied to ${COPY_D1}, changed, restored to bookmark ${bookmark}; the change was gone (${gone}); ${orgs} companies.

To put a company back for real (overwrites it): see DEPLOY.md → "Restoring data".
Delete the copy: \`npx wrangler d1 delete ${COPY_D1}\`. The snapshot file holds real data: delete it when done.
`;
writeFileSync("drill/REPORT.md", report);
console.log(`\nDone in ${total}s. Report: drill/REPORT.md`);
