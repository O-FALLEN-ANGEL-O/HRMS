/**
 * One company's database: a Durable Object with its own SQLite storage.
 *
 * The Next.js app talks to it through drizzle's sqlite-proxy driver (see
 * client.ts): each query is one RPC call to `query`, and `batch` runs several
 * statements in a single transaction. The object brings its schema up to date
 * when it starts, so a new company needs no setup step.
 */
import { DurableObject } from "cloudflare:workers";
import { MIGRATIONS } from "./migrations.gen";
import { buildSeedStatements, TABLES_IN_DELETE_ORDER } from "./seed";

export type QueryMethod = "run" | "all" | "values" | "get";
export type BatchItem = { sql: string; params: unknown[]; method: QueryMethod };
type SqlValue = string | number | null | ArrayBuffer;

const toSql = (v: unknown): SqlValue => {
  if (v === undefined || v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number" || typeof v === "string" || v instanceof ArrayBuffer) return v;
  if (v instanceof Date) return v.toISOString();
  return JSON.stringify(v);
};

export class OrgDatabase extends DurableObject<CloudflareEnv> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: CloudflareEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    void ctx.blockConcurrencyWhile(async () => this.migrate());
  }

  private migrate() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    const done = new Set(
      this.sql
        .exec<{ name: string }>("SELECT name FROM _migrations")
        .toArray()
        .map((r) => r.name),
    );
    for (const m of MIGRATIONS) {
      if (done.has(m.name)) continue;
      this.ctx.storage.transactionSync(() => {
        for (const s of m.statements) this.sql.exec(s);
        this.sql.exec("INSERT INTO _migrations (name, applied_at) VALUES (?, ?)", m.name, new Date().toISOString());
      });
    }
  }

  private run(sql: string, params: unknown[], method: QueryMethod): { rows: unknown[] } {
    const cursor = this.sql.exec(sql, ...params.map(toSql));
    if (method === "run") {
      cursor.toArray();
      return { rows: [] };
    }
    const rows = Array.from(cursor.raw()) as unknown[][];
    return { rows: method === "get" ? (rows[0] as unknown[]) : rows };
  }

  /** One statement. Called for every drizzle query. */
  query(sql: string, params: unknown[], method: QueryMethod) {
    return this.run(sql, params, method);
  }

  /** Several statements in one transaction. */
  batch(items: BatchItem[]) {
    return this.ctx.storage.transactionSync(() => items.map((i) => this.run(i.sql, i.params, i.method)));
  }

  /** Has this company been created yet? */
  exists(): boolean {
    const row = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM org_settings").one();
    return row.n > 0;
  }

  /** Loads the demo company if this database is empty. Returns true if it seeded. */
  ensureDemo(orgId: string, today: string): boolean {
    if (this.exists()) return false;
    this.resetDemo(orgId, today);
    return true;
  }

  /** Wipes everything and reloads the demo company. */
  resetDemo(orgId: string, today: string): number {
    const statements = buildSeedStatements(orgId, today, { includeDeletes: true });
    this.ctx.storage.transactionSync(() => {
      for (const s of statements) this.sql.exec(s);
    });
    return statements.length;
  }

  /**
   * Everything the company has stored, as plain rows per table, for a data
   * export. Secrets (password hashes, session ids, invite tokens) and raw
   * file bytes are left out.
   */
  exportAll(): Record<string, Record<string, unknown>[]> {
    const SKIP_TABLES = new Set(["sessions", "document_chunks", "_migrations"]);
    const SKIP_COLS = new Set(["password_hash", "invite_token", "invite_expires_at", "signature"]);
    const out: Record<string, Record<string, unknown>[]> = {};
    for (const t of [...TABLES_IN_DELETE_ORDER].reverse()) {
      if (SKIP_TABLES.has(t)) continue;
      out[t] = this.sql
        .exec(`SELECT * FROM ${t}`)
        .toArray()
        .map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !SKIP_COLS.has(k))));
    }
    return out;
  }

  /** Deletes all of this company's data. */
  destroy() {
    this.ctx.storage.transactionSync(() => {
      for (const t of TABLES_IN_DELETE_ORDER) this.sql.exec(`DELETE FROM ${t}`);
    });
  }
}
