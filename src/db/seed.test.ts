import { describe, expect, it } from "vitest";
import { MIGRATIONS } from "./migrations.gen";
import { buildSeedStatements } from "./seed";

// node:sqlite stands in for the Durable Object's SQLite to check the schema and demo data agree.
const sqlite = await import("node:sqlite").catch(() => null);

describe.skipIf(!sqlite)("demo company", () => {
  it("loads into a fresh database and resets cleanly", () => {
    const db = new sqlite!.DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON");
    for (const m of MIGRATIONS) for (const s of m.statements) db.exec(s);
    const statements = buildSeedStatements("demo", "2026-12-01", { includeDeletes: true, now: new Date("2026-12-01T09:30:00Z") });
    for (const s of statements) db.exec(s);
    for (const s of statements) db.exec(s); // the nightly reset runs the same statements again
    const count = (t: string) => (db.prepare(`select count(*) n from ${t}`).get() as { n: number }).n;
    expect(count("employees")).toBeGreaterThan(30);
    expect(count("offices")).toBe(8);
    expect(count("payroll_rules")).toBe(5);
    const currencies = (db.prepare("select distinct currency from payslips order by currency").all() as { currency: string }[]).map((r) => r.currency);
    expect(currencies).toEqual(["AED", "GBP", "INR", "SGD", "USD"]);
    expect(count("roster_entries")).toBeGreaterThan(50);
    expect(count("signature_requests")).toBe(5);
  });
});
