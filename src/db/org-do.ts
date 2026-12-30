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
import { sessionKeys } from "../lib/session-key";
import { EXPIRY_REMIND_AT } from "../lib/doc-expiry";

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

/** Tables whose changes aren't worth telling open pages about. */
const QUIET_TABLES = new Set(["sessions", "audit_log", "assistant_log", "_migrations", "email_outbox", "api_keys"]);
const WRITE_TABLE = /^\s*(?:insert\s+(?:or\s+\w+\s+)?into|update|delete\s+from)\s+"?(\w+)"?/i;

type Attachment = { employeeId: string; name: string; hue: number };

export class OrgDatabase extends DurableObject<CloudflareEnv> {
  private sql: SqlStorage;
  private changed = new Set<string>();
  private flushQueued = false;

  constructor(ctx: DurableObjectState, env: CloudflareEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    void ctx.blockConcurrencyWhile(async () => this.migrate());
    // Keep-alive pings are answered without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /* ---------------- Real-time sync ----------------
   * Every open HR+ tab keeps a WebSocket to its company's object. After any
   * write we tell them which tables changed (names only, never data); each tab
   * then re-fetches the page it's showing, so lists, badges and approvals
   * update everywhere within a second. The sockets hibernate between messages.
   */

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const sessionId = new URL(request.url).searchParams.get("s") ?? "";
    const keys = await sessionKeys(sessionId);
    if (!keys.length) return new Response("Not signed in", { status: 401 });
    const row = this.sql
      .exec<{ employee_id: string; name: string; hue: number }>(
        "SELECT s.employee_id, e.name, e.hue FROM sessions s JOIN employees e ON e.id = s.employee_id WHERE s.id IN (?, ?) AND s.expires_at > ? AND e.status != 'exited'",
        keys[0],
        keys[1],
        new Date().toISOString(),
      )
      .toArray()[0];
    if (!row) return new Response("Not signed in", { status: 401 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [row.employee_id]);
    server.serializeAttachment({ employeeId: row.employee_id, name: row.name, hue: row.hue } satisfies Attachment);
    this.broadcastPresence();
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage() {
    // Clients only listen; nothing to do.
  }

  webSocketClose(ws: WebSocket, code: number) {
    try {
      ws.close(code, "bye");
    } catch {}
    this.broadcastPresence(ws);
  }

  webSocketError(ws: WebSocket) {
    this.broadcastPresence(ws);
  }

  private send(msg: unknown, skip?: WebSocket) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === skip) continue;
      try {
        ws.send(data);
      } catch {}
    }
  }

  private broadcastPresence(leaving?: WebSocket) {
    const online = new Map<string, Attachment>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === leaving) continue;
      const a = ws.deserializeAttachment() as Attachment | null;
      if (a) online.set(a.employeeId, a);
    }
    this.send({ type: "presence", online: [...online.values()] }, leaving);
  }

  private noteWrite(sql: string) {
    const t = sql.match(WRITE_TABLE)?.[1];
    if (!t || QUIET_TABLES.has(t)) return;
    this.changed.add(t);
    if (this.flushQueued) return;
    this.flushQueued = true;
    // Batch every write in this turn into one message.
    queueMicrotask(() => {
      this.flushQueued = false;
      const tables = [...this.changed];
      this.changed.clear();
      if (tables.length) this.send({ type: "changed", tables, at: Date.now() });
    });
  }

  /** Tells every open tab to refresh, e.g. after the demo reset. */
  announce(tables: string[]) {
    this.send({ type: "changed", tables, at: Date.now() });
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
    if (!/^\s*select/i.test(sql)) this.noteWrite(sql);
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
    this.send({ type: "reset" });
    return statements.length;
  }

  /**
   * Everything the company has stored, as plain rows per table, for a data
   * export. Secrets (password hashes, session ids, invite and email tokens,
   * two-step seeds, calendar feed tokens, API key hashes, webhook signing
   * secrets, push keys) and raw file bytes are left out.
   */
  exportAll(): Record<string, Record<string, unknown>[]> {
    const SKIP_TABLES = new Set(["sessions", "document_chunks", "_migrations"]);
    const SKIP_COLS = new Set(["password_hash", "invite_token", "invite_expires_at", "signature", "email_token", "totp_secret", "calendar_token"]);
    const SKIP_TABLE_COLS: Record<string, string[]> = { api_keys: ["hash"], webhooks: ["secret"], push_subscriptions: ["endpoint", "p256dh", "auth"] };
    const out: Record<string, Record<string, unknown>[]> = {};
    for (const t of [...TABLES_IN_DELETE_ORDER].reverse()) {
      if (SKIP_TABLES.has(t)) continue;
      out[t] = this.sql
        .exec(`SELECT * FROM ${t}`)
        .toArray()
        .map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !SKIP_COLS.has(k) && !SKIP_TABLE_COLS[t]?.includes(k))));
    }
    return out;
  }

  /**
   * Daily nudge: anything waiting for approval for more than two days gets a
   * reminder notification to whoever has to decide it (the manager, their
   * stand-in, or the People team for second-step items). Once a day at most.
   */
  remindStale(now = new Date()): number {
    if (!this.exists()) return 0;
    const cutoff = new Date(now.getTime() - 2 * 86_400_000).toISOString();
    const today = now.toISOString().slice(0, 10);
    const rows = this.sql
      .exec<{ approver: string | null; delegate: string | null; delegate_until: string | null; step: number; kind: string }>(
        `SELECT m.id AS approver, m.delegate_id AS delegate, m.delegate_until, r.step, 'leave' AS kind
           FROM leave_requests r JOIN employees e ON e.id = r.employee_id LEFT JOIN employees m ON m.id = e.manager_id
          WHERE r.status = 'pending' AND r.created_at < ?
         UNION ALL
         SELECT m.id, m.delegate_id, m.delegate_until, x.step, 'expense'
           FROM expenses x JOIN employees e ON e.id = x.employee_id LEFT JOIN employees m ON m.id = e.manager_id
          WHERE x.status = 'pending' AND x.created_at < ?`,
        cutoff,
        cutoff,
      )
      .toArray();
    const team = this.sql
      .exec<{ id: string }>("SELECT id FROM employees WHERE role IN ('hr','admin') AND status != 'exited'")
      .toArray()
      .map((r) => r.id);
    const counts = new Map<string, number>();
    for (const r of rows) {
      const to = r.step >= 2 || !r.approver ? team : [r.approver, ...(r.delegate && (r.delegate_until ?? "") >= today ? [r.delegate] : [])];
      for (const id of to) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    let sent = 0;
    for (const [id, n] of counts) {
      const already = this.sql
        .exec(
          "SELECT 1 FROM notifications WHERE employee_id = ? AND title = ? AND created_at >= ?",
          id,
          "{n} request(s) have waited more than two days for you",
          `${today}T00:00:00`,
        )
        .toArray().length;
      if (already) continue;
      this.sql.exec(
        "INSERT INTO notifications (id, employee_id, title, vars, href, created_at) VALUES (?, ?, ?, ?, '/approvals', ?)",
        `nt_${crypto.randomUUID().slice(0, 12)}`,
        id,
        "{n} request(s) have waited more than two days for you",
        JSON.stringify({ n }),
        now.toISOString(),
      );
      this.noteWrite("insert into notifications");
      sent++;
    }
    return sent;
  }

  /**
   * Daily: personal documents (passports, visas, permits, licences) that run
   * out in 60, 30 or 7 days, or today, get a notification to the person and the
   * People team. Each document and day at most once.
   */
  remindExpiring(now = new Date()): number {
    if (!this.exists()) return 0;
    const today = now.toISOString().slice(0, 10);
    const day = (n: number) => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
    const marks = EXPIRY_REMIND_AT.map(day);
    const docs = this.sql
      .exec<{ id: string; title: string; employee_id: string; expires_on: string; name: string }>(
        `SELECT d.id, d.title, d.employee_id, d.expires_on, e.name FROM documents d JOIN employees e ON e.id = d.employee_id
          WHERE d.expires_on IN (${marks.map(() => "?").join(",")}) AND e.status != 'exited'`,
        ...marks,
      )
      .toArray();
    if (!docs.length) return 0;
    const team = this.sql
      .exec<{ id: string }>("SELECT id FROM employees WHERE role IN ('hr','admin') AND status != 'exited'")
      .toArray()
      .map((r) => r.id);
    let sent = 0;
    for (const d of docs) {
      const days = Math.round((Date.parse(d.expires_on) - Date.parse(today)) / 86_400_000);
      const href = `/documents/${d.id}`;
      for (const to of new Set([d.employee_id, ...team])) {
        const mine = to === d.employee_id;
        const title =
          days === 0
            ? mine
              ? "Your {title} expires today"
              : "{name}'s {title} expires today"
            : mine
              ? "Your {title} expires in {n} days"
              : "{name}'s {title} expires in {n} days";
        const already = this.sql
          .exec("SELECT 1 FROM notifications WHERE employee_id = ? AND href = ? AND created_at >= ?", to, href, `${today}T00:00:00`)
          .toArray().length;
        if (already) continue;
        this.sql.exec(
          "INSERT INTO notifications (id, employee_id, title, vars, href, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          `nt_${crypto.randomUUID().slice(0, 12)}`,
          to,
          title,
          JSON.stringify({ title: d.title, name: d.name.split(" ")[0], n: days }),
          href,
          now.toISOString(),
        );
        sent++;
      }
    }
    if (sent) this.noteWrite("insert into notifications");
    return sent;
  }

  /** What the onboarding emails need to know: admins who want email, headcount, and first milestones. */
  onboardingFacts(): { admins: { email: string; name: string }[]; active: number; payrollRuns: number; invitesAccepted: number } {
    if (!this.exists()) return { admins: [], active: 0, payrollRuns: 0, invitesAccepted: 0 };
    const admins = this.sql
      .exec<{ email: string; name: string }>("SELECT email, name FROM employees WHERE role = 'admin' AND status != 'exited' AND email_alerts = 1")
      .toArray();
    const n = (q: string) => Number(this.sql.exec<{ n: number }>(q).one().n);
    return {
      admins: admins.map((a) => ({ email: a.email, name: a.name })),
      active: n("SELECT count(*) AS n FROM employees WHERE status != 'exited'"),
      payrollRuns: n("SELECT count(*) AS n FROM payroll_runs"),
      invitesAccepted: n("SELECT count(*) AS n FROM employees WHERE password_hash IS NOT NULL"),
    };
  }

  /** People not yet exited: the seats a subscription pays for. */
  activeCount(): number {
    if (!this.exists()) return 0;
    return Number(this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM employees WHERE status != 'exited'").one().n);
  }

  /**
   * Point-in-time recovery, for the operator only (worker.ts /__ops/restore).
   * Puts this company's whole database back to how it was at `at` (or at an
   * exact bookmark, which is how a restore is undone), then restarts the object.
   * Returns the bookmark from just before, so the restore can be reversed.
   */
  async restoreTo(target: { at?: string; bookmark?: string }): Promise<{ restoredTo: string; undo: string }> {
    const undo = await this.ctx.storage.getCurrentBookmark();
    const restoredTo = target.bookmark ?? (await this.ctx.storage.getBookmarkForTime(new Date(target.at!)));
    await this.ctx.storage.onNextSessionRestoreBookmark(restoredTo);
    // Restart after replying, so the restore takes effect on the next request.
    setTimeout(() => this.ctx.abort("point-in-time restore"), 50);
    return { restoredTo, undo };
  }

  /** Deletes all of this company's data. */
  destroy() {
    this.ctx.storage.transactionSync(() => {
      for (const t of TABLES_IN_DELETE_ORDER) this.sql.exec(`DELETE FROM ${t}`);
    });
  }
}
