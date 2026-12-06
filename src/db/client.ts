import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { getTableColumns } from "drizzle-orm";
import * as schema from "./schema";
import { todayIn } from "@/lib/utils";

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

/** A drizzle client for one company's database. */
export async function orgDb(orgId: string) {
  if (!validOrgId(orgId)) throw new Error("Invalid organisation");
  const stub = await orgStub(orgId);
  if (orgId === DEMO_ORG_ID) {
    demoReady ??= stub.ensureDemo(DEMO_ORG_ID, todayIn("Asia/Kolkata")).catch((e) => {
      demoReady = null;
      throw e;
    });
    await demoReady;
  }
  return drizzle(
    async (sql, params, method) => stub.query(sql, params, method) as Promise<{ rows: unknown[] }>,
    async (batch) => stub.batch(batch) as Promise<{ rows: unknown[] }[]>,
    { schema },
  );
}

/** The company the signed-in person belongs to, from the session cookie (`orgId.sessionId`). */
export const currentOrgId = cache(async (): Promise<string | null> => {
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  const id = raw?.split(".")[0];
  return validOrgId(id) ? id : null;
});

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
