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
];

let ready: Promise<D1Database> | null = null;

async function control(): Promise<D1Database> {
  ready ??= (async () => {
    const { DB } = await getEnv();
    const has = await DB.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='directory'").first();
    if (!has) await DB.batch(SCHEMA.map((s) => DB.prepare(s)));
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
