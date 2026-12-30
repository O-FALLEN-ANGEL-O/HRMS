import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { emailForToken, ensureTables, isOptedOut, optIn, optOut, tokenFor } from "./unsubscribe";

/** A tiny D1 look-alike over Node's built-in SQLite. */
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (q: string, v: unknown[] = []) => ({
    bind: (...b: unknown[]) => stmt(q, b),
    run: async () => db.prepare(q).run(...(v as never[])),
    first: async <T,>() => (db.prepare(q).get(...(v as never[])) as T) ?? null,
  });
  return { prepare: (q: string) => stmt(q) };
}

describe("tip email unsubscribe", () => {
  it("a token maps to its address, and opting out sticks until undone", async () => {
    const db = fakeD1();
    await ensureTables(db);
    await ensureTables(db); // safe to run every night
    const t = await tokenFor(db, "Asha@Example.com ");
    expect(t).toMatch(/^[0-9a-f]{48}$/);
    expect(await emailForToken(db, t)).toBe("asha@example.com");
    expect(await isOptedOut(db, "asha@example.com")).toBe(false);
    await optOut(db, "asha@example.com");
    await optOut(db, "asha@example.com"); // pressing twice is fine
    expect(await isOptedOut(db, "ASHA@example.com")).toBe(true);
    await optIn(db, "asha@example.com");
    expect(await isOptedOut(db, "asha@example.com")).toBe(false);
  });

  it("refuses made-up or malformed tokens", async () => {
    const db = fakeD1();
    await ensureTables(db);
    expect(await emailForToken(db, "0".repeat(48))).toBeNull();
    expect(await emailForToken(db, "' OR 1=1 --")).toBeNull();
    expect(await emailForToken(db, "")).toBeNull();
  });

  it("each email gets its own token", async () => {
    const db = fakeD1();
    await ensureTables(db);
    const a = await tokenFor(db, "a@x.com");
    const b = await tokenFor(db, "a@x.com");
    expect(a).not.toBe(b);
    expect(await emailForToken(db, b)).toBe("a@x.com");
  });
});
