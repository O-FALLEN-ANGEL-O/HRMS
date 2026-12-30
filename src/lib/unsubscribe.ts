/**
 * One-click unsubscribe for HR+ tip emails (the onboarding nudges). Account,
 * security and approval emails aren't affected; those follow My profile.
 *
 * Each email carries a random token that maps to the address it was sent to.
 * GET shows a confirm button (so link scanners can't unsubscribe anyone);
 * POST records the opt-out, which also serves RFC 8058 one-click from mail apps.
 * Plain D1 tables, created on first use like `nudges`.
 */
type D1 = {
  prepare(q: string): { bind(...v: unknown[]): { run(): Promise<unknown>; first<T>(): Promise<T | null> }; run(): Promise<unknown> };
};

const TABLES = [
  "CREATE TABLE IF NOT EXISTS email_optouts (email TEXT PRIMARY KEY, at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS unsub_tokens (token TEXT PRIMARY KEY, email TEXT NOT NULL, created_at TEXT NOT NULL)",
];

export async function ensureTables(db: D1) {
  for (const q of TABLES) await db.prepare(q).run();
}

const norm = (email: string) => email.trim().toLowerCase();

export async function isOptedOut(db: D1, email: string) {
  return !!(await db.prepare("SELECT 1 AS x FROM email_optouts WHERE email = ?").bind(norm(email)).first<{ x: number }>());
}

/** A fresh random token for one email to one address. */
export async function tokenFor(db: D1, email: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  await db.prepare("INSERT INTO unsub_tokens (token, email, created_at) VALUES (?, ?, ?)").bind(token, norm(email), new Date().toISOString()).run();
  return token;
}

export async function emailForToken(db: D1, token: string) {
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  return (await db.prepare("SELECT email FROM unsub_tokens WHERE token = ?").bind(token).first<{ email: string }>())?.email ?? null;
}

export async function optOut(db: D1, email: string) {
  await db.prepare("INSERT OR IGNORE INTO email_optouts (email, at) VALUES (?, ?)").bind(norm(email), new Date().toISOString()).run();
}

export async function optIn(db: D1, email: string) {
  await db.prepare("DELETE FROM email_optouts WHERE email = ?").bind(norm(email)).run();
}
