import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { getTableColumns } from "drizzle-orm";
import * as schema from "./schema";
import { todayIn } from "@/lib/utils";
import { checkBudget } from "@/lib/deadline";

export const SESSION_COOKIE = "hrp_session";
export const DEMO_ORG_ID = "demo";

export async function getEnv(): Promise<CloudflareEnv> {
  const { env } = await getCloudflareContext({ async: true });
  return env as CloudflareEnv;
}

export const validOrgId = (id: string | undefined | null): id is string => !!id && /^[a-z0-9-]{3,40}$/.test(id);

export async function orgStub(orgId: string) {
  const env = await getEnv();
  return env.ORG.get(env.ORG.idFromName(orgId));
}

let demoReady: Promise<unknown> | null = null;
const knownOrgs = new Set<string>();

export class UnknownOrganisationError extends Error {
  constructor() {
    super("Unknown organisation");
  }
}

/**
 * A drizzle client for one company's database. The company must be registered in
 * the control plane, so a forged cookie or link can't spin up or poke at a
 * database that doesn't belong to a real company. `creating` is for sign-up only.
 */
export async function orgDb(orgId: string, opts: { creating?: boolean } = {}) {
  if (!validOrgId(orgId)) throw new Error("Invalid organisation");
  if (orgId !== DEMO_ORG_ID && !opts.creating && !knownOrgs.has(orgId)) {
    const { orgExists } = await import("./control");
    if (!(await orgExists(orgId))) throw new UnknownOrganisationError();
    knownOrgs.add(orgId);
  }
  const stub = await orgStub(orgId);
  if (orgId === DEMO_ORG_ID) {
    demoReady ??= stub.ensureDemo(DEMO_ORG_ID, todayIn("Asia/Kolkata")).catch((e) => {
      demoReady = null;
      throw e;
    });
    await demoReady;
  }
  return drizzle(
    // Each query first checks the request's time budget, so a request that ran out
    // of time stops between steps instead of carrying on behind the reply.
    async (sql, params, method) => {
      checkBudget();
      return stub.query(sql, params, method) as Promise<{ rows: unknown[] }>;
    },
    async (batch) => {
      checkBudget();
      return stub.batch(batch) as Promise<{ rows: unknown[] }[]>;
    },
    { schema },
  );
}

/** Like orgDb, but null for a company that doesn't exist (for ids that come from links and keys). */
export async function orgDbIfExists(orgId: string) {
  try {
    return await orgDb(orgId);
  } catch (e) {
    if (e instanceof UnknownOrganisationError) return null;
    throw e;
  }
}

/** The company the signed-in person belongs to, from the session cookie (`orgId.sessionId`). */
export const currentOrgId = cache(async (): Promise<string | null> => {
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  const id = raw?.split(".")[0];
  if (!validOrgId(id)) return null;
  if (id === DEMO_ORG_ID || knownOrgs.has(id)) return id;
  const { orgExists } = await import("./control");
  if (!(await orgExists(id))) return null;
  knownOrgs.add(id);
  return id;
});

/** Forget a company that was deleted (this isolate; others recheck on their next cold start). */
export function forgetOrg(id: string) {
  knownOrgs.delete(id);
}

export class NoOrganisationError extends Error {
  constructor() {
    super("Not signed in to a company.");
  }
}

/** The signed-in company's database. */
export const getDb = cache(async () => {
  const id = await currentOrgId();
  if (!id) throw new NoOrganisationError();
  return orgDb(id);
});

export type Db = Awaited<ReturnType<typeof orgDb>>;
export { schema };

/**
 * Durable Object SQLite allows at most 100 bound parameters per statement, so
 * multi-row inserts are split into chunks. Returns the insert statements for a batch.
 */
export function insertChunks<TTable extends Parameters<Db["insert"]>[0]>(db: Db, table: TTable, rows: TTable["$inferInsert"][]) {
  if (rows.length === 0) return [];
  // Every column can become a parameter (values, $defaultFn), so size chunks by the table's width.
  const cols = Object.keys(getTableColumns(table as never)).length;
  const per = Math.max(1, Math.floor(100 / cols));
  const out = [];
  for (let i = 0; i < rows.length; i += per) out.push(db.insert(table).values(rows.slice(i, i + per)));
  return out;
}
