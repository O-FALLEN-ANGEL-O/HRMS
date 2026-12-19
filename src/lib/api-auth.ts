import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { orgDbIfExists, schema, validOrgId, type Db } from "@/db/client";
import { sha256Hex } from "./password";

/** Checks a `Bearer hrp_<org>_<secret>` key. Returns the company's database, or a 401 response. */
export async function apiAuth(req: Request): Promise<{ db: Db } | Response> {
  const key = req.headers.get("authorization")?.match(/^Bearer\s+(hrp_[a-z0-9-]+_[a-z0-9]+)$/i)?.[1];
  const orgId = key?.split("_")[1];
  const deny = () => Response.json({ error: "Invalid or missing API key." }, { status: 401, headers: { "www-authenticate": "Bearer" } });
  if (!key || !validOrgId(orgId)) return deny();
  const db = await orgDbIfExists(orgId);
  if (!db) return deny();
  const hash = await sha256Hex(new TextEncoder().encode(key));
  const row = await db.query.apiKeys.findFirst({ where: and(eq(schema.apiKeys.hash, hash), isNull(schema.apiKeys.revokedAt)) });
  if (!row) return deny();
  if (!row.lastUsedAt || Date.now() - Date.parse(row.lastUsedAt) > 3_600_000)
    await db.update(schema.apiKeys).set({ lastUsedAt: new Date().toISOString() }).where(eq(schema.apiKeys.id, row.id));
  return { db };
}

export const json = (data: unknown) => Response.json({ data }, { headers: { "cache-control": "no-store" } });
export const dateParam = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
