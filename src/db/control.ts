import "server-only";
import { getEnv } from "./client";

/**
 * The shared "control plane" in D1: which companies exist and which company
 * each email address belongs to (so sign-in needs only an email). Each
 * company's own data lives in its own database (org-do.ts).
 */

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS orgs (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, country TEXT NOT NULL, created_at TEXT NOT NULL, is_demo INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS directory (email TEXT NOT NULL, org_id TEXT NOT NULL, PRIMARY KEY (email, org_id))`,
  `CREATE TABLE IF NOT EXISTS signup_log (ip TEXT NOT NULL, at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS signup_log_ip ON signup_log (ip, at)`,
  `CREATE TABLE IF NOT EXISTS login_failures (key TEXT NOT NULL, at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS login_failures_key ON login_failures (key, at)`,
  `CREATE TABLE IF NOT EXISTS app_secrets (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  // One row per company that has started paying (or tried to). No row = trial, then Free.
  `CREATE TABLE IF NOT EXISTS billing (org_id TEXT PRIMARY KEY, plan TEXT NOT NULL DEFAULT 'free', status TEXT NOT NULL DEFAULT 'none', period TEXT NOT NULL DEFAULT 'monthly', currency TEXT NOT NULL DEFAULT 'INR', seats INTEGER NOT NULL DEFAULT 0, provider_sub_id TEXT, current_period_end TEXT, cancel_at_period_end INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS billing_sub ON billing (provider_sub_id)`,
];

let ready: Promise<D1Database> | null = null;

async function control(): Promise<D1Database> {
  ready ??= (async () => {
    const { DB } = await getEnv();
    // Idempotent, once per isolate, so new control tables appear on existing deployments too.
    await DB.batch(SCHEMA.map((s) => DB.prepare(s)));
    return DB;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

export type OrgRow = { id: string; slug: string; name: string; country: string; created_at: string; is_demo: number };

export async function orgsForEmail(email: string): Promise<OrgRow[]> {
  const db = await control();
  const { results } = await db
    .prepare("SELECT o.* FROM directory d JOIN orgs o ON o.id = d.org_id WHERE d.email = ? ORDER BY o.created_at")
    .bind(email.toLowerCase())
    .all<OrgRow>();
  return results;
}

export async function orgExists(id: string) {
  const db = await control();
  return !!(await db.prepare("SELECT 1 FROM orgs WHERE id = ?").bind(id).first());
}

export async function slugTaken(slug: string) {
  const db = await control();
  return !!(await db.prepare("SELECT 1 FROM orgs WHERE slug = ?").bind(slug).first());
}

export async function registerOrg(org: { id: string; slug: string; name: string; country: string; isDemo?: boolean }, adminEmail: string) {
  const db = await control();
  await db.batch([
    db
      .prepare("INSERT INTO orgs (id, slug, name, country, created_at, is_demo) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(org.id, org.slug, org.name, org.country, new Date().toISOString(), org.isDemo ? 1 : 0),
    db.prepare("INSERT OR IGNORE INTO directory (email, org_id) VALUES (?, ?)").bind(adminEmail.toLowerCase(), org.id),
  ]);
}

export async function renameOrg(id: string, name: string) {
  const db = await control();
  await db.prepare("UPDATE orgs SET name = ? WHERE id = ?").bind(name, id).run();
}

export async function directoryAdd(orgId: string, email: string) {
  const db = await control();
  await db.prepare("INSERT OR IGNORE INTO directory (email, org_id) VALUES (?, ?)").bind(email.toLowerCase(), orgId).run();
}

export async function directoryRemove(orgId: string, email: string) {
  const db = await control();
  await db.prepare("DELETE FROM directory WHERE email = ? AND org_id = ?").bind(email.toLowerCase(), orgId).run();
}

export async function directoryAddMany(orgId: string, emails: string[]) {
  if (emails.length === 0) return;
  const db = await control();
  const stmt = db.prepare("INSERT OR IGNORE INTO directory (email, org_id) VALUES (?, ?)");
  for (let i = 0; i < emails.length; i += 50) await db.batch(emails.slice(i, i + 50).map((e) => stmt.bind(e.toLowerCase(), orgId)));
}

/** Records a sign-up attempt and says whether this IP is over the hourly limit. */
export async function signupAllowed(ip: string, perHour = 5): Promise<boolean> {
  const db = await control();
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const row = await db.prepare("SELECT count(*) AS n FROM signup_log WHERE ip = ? AND at > ?").bind(ip, since).first<{ n: number }>();
  if ((row?.n ?? 0) >= perHour) return false;
  await db.prepare("INSERT INTO signup_log (ip, at) VALUES (?, ?)").bind(ip, new Date().toISOString()).run();
  return true;
}

/* ---------------- Sign-in throttling ---------------- */

const LOCK_WINDOW_MS = 15 * 60_000;
const MAX_PER_EMAIL = 8;
const MAX_PER_IP = 40;

/** Minutes until this email or IP may try again, or 0 when sign-in is allowed. */
export async function signInLockedFor(email: string, ip: string): Promise<number> {
  const db = await control();
  const since = new Date(Date.now() - LOCK_WINDOW_MS).toISOString();
  const rows = await db
    .prepare("SELECT key, COUNT(*) AS n, MIN(at) AS first FROM login_failures WHERE key IN (?, ?) AND at > ? GROUP BY key")
    .bind(`e:${email}`, `i:${ip}`, since)
    .all<{ key: string; n: number; first: string }>();
  const over = rows.results.filter((r) => r.n >= (r.key.startsWith("e:") ? MAX_PER_EMAIL : MAX_PER_IP));
  if (!over.length) return 0;
  const unlock = Math.max(...over.map((r) => Date.parse(r.first) + LOCK_WINDOW_MS));
  return Math.max(1, Math.ceil((unlock - Date.now()) / 60_000));
}

export async function recordSignInFailure(email: string, ip: string) {
  const db = await control();
  const at = new Date().toISOString();
  await db.batch([
    db.prepare("INSERT INTO login_failures (key, at) VALUES (?, ?)").bind(`e:${email}`, at),
    db.prepare("INSERT INTO login_failures (key, at) VALUES (?, ?)").bind(`i:${ip}`, at),
    db.prepare("DELETE FROM login_failures WHERE at < ?").bind(new Date(Date.now() - 24 * 3_600_000).toISOString()),
  ]);
}

export async function clearSignInFailures(email: string) {
  const db = await control();
  await db.prepare("DELETE FROM login_failures WHERE key = ?").bind(`e:${email}`).run();
}

/** Removes a company from the directory after it's deleted. */
export async function unregisterOrg(id: string) {
  const db = await control();
  await db.batch([db.prepare("DELETE FROM directory WHERE org_id = ?").bind(id), db.prepare("DELETE FROM orgs WHERE id = ?").bind(id)]);
}

/** App-wide generated secrets (e.g. the Web Push VAPID key pair), created on first use. */
export async function appSecret(key: string, create: () => Promise<string>): Promise<string> {
  const db = await control();
  const row = await db.prepare("SELECT value FROM app_secrets WHERE key = ?").bind(key).first<{ value: string }>();
  if (row) return row.value;
  const value = await create();
  await db.prepare("INSERT OR IGNORE INTO app_secrets (key, value) VALUES (?, ?)").bind(key, value).run();
  // Another request may have won the race; use whatever was stored.
  return (await db.prepare("SELECT value FROM app_secrets WHERE key = ?").bind(key).first<{ value: string }>())!.value;
}

export async function orgInfo(id: string): Promise<OrgRow | null> {
  const db = await control();
  return (await db.prepare("SELECT * FROM orgs WHERE id = ?").bind(id).first<OrgRow>()) ?? null;
}

export type BillingRow = {
  org_id: string;
  plan: "free" | "growth" | "enterprise";
  status: "none" | "created" | "active" | "past_due" | "cancelled";
  period: "monthly" | "yearly";
  currency: "INR" | "USD";
  seats: number;
  provider_sub_id: string | null;
  current_period_end: string | null;
  cancel_at_period_end: number;
  updated_at: string;
};

export async function getBilling(orgId: string): Promise<BillingRow | null> {
  const db = await control();
  return (await db.prepare("SELECT * FROM billing WHERE org_id = ?").bind(orgId).first<BillingRow>()) ?? null;
}

export async function billingBySubscription(subId: string): Promise<BillingRow | null> {
  const db = await control();
  return (await db.prepare("SELECT * FROM billing WHERE provider_sub_id = ?").bind(subId).first<BillingRow>()) ?? null;
}

export async function saveBilling(orgId: string, patch: Partial<Omit<BillingRow, "org_id" | "updated_at">>) {
  const db = await control();
  const cur = await getBilling(orgId);
  const row = {
    plan: "free",
    status: "none",
    period: "monthly",
    currency: "INR",
    seats: 0,
    provider_sub_id: null,
    current_period_end: null,
    cancel_at_period_end: 0,
    ...(cur ?? {}),
    ...patch,
  } as BillingRow;
  await db
    .prepare(
      `INSERT INTO billing (org_id, plan, status, period, currency, seats, provider_sub_id, current_period_end, cancel_at_period_end, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(org_id) DO UPDATE SET plan = excluded.plan, status = excluded.status, period = excluded.period, currency = excluded.currency,
         seats = excluded.seats, provider_sub_id = excluded.provider_sub_id, current_period_end = excluded.current_period_end,
         cancel_at_period_end = excluded.cancel_at_period_end, updated_at = excluded.updated_at`,
    )
    .bind(
      orgId,
      row.plan,
      row.status,
      row.period,
      row.currency,
      row.seats,
      row.provider_sub_id,
      row.current_period_end,
      row.cancel_at_period_end,
      new Date().toISOString(),
    )
    .run();
}

/** Companies with a live subscription, for the nightly seat sync. */
export async function activeSubscriptions(): Promise<BillingRow[]> {
  const db = await control();
  const { results } = await db.prepare("SELECT * FROM billing WHERE status IN ('active','past_due') AND provider_sub_id IS NOT NULL").all<BillingRow>();
  return results;
}
