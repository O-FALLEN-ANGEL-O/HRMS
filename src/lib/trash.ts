import "server-only";
import { and, eq, inArray, lt } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import * as schema from "@/db/schema";
import { newId } from "./utils";

/**
 * Undo after delete. A delete first copies the rows it is about to remove into
 * `trash`, then deletes them, and returns the trash id. Pressing Undo within
 * UNDO_MINUTES puts the same rows back. Only the person who deleted can undo.
 */
export const UNDO_MINUTES = 10;

/** Tables that support undo, by name, so a stored payload can only ever write to these. */
const TABLES = {
  policies: schema.policies,
  holidays: schema.holidays,
  departments: schema.departments,
  offices: schema.offices,
  leave_types: schema.leaveTypes,
  document_templates: schema.documentTemplates,
  objectives: schema.objectives,
  key_results: schema.keyResults,
} as const;
export type TrashTable = keyof typeof TABLES;

type Db = Awaited<ReturnType<typeof import("@/db/client").getDb>>;
type Entry = { table: TrashTable; rows: Record<string, unknown>[] };

/** Copies the rows to the trash before they're deleted. Returns the id Undo needs. */
export async function stash(db: Db, actorId: string, entries: Entry[]): Promise<string> {
  const id = newId("trash");
  const now = new Date();
  await db.delete(schema.trash).where(lt(schema.trash.expiresAt, now.toISOString()));
  await db.insert(schema.trash).values({
    id,
    actorId,
    payload: JSON.stringify(entries.filter((e) => e.rows.length)),
    expiresAt: new Date(now.getTime() + UNDO_MINUTES * 60_000).toISOString(),
  });
  return id;
}

/** Puts the rows back. Returns the table names restored, or null if it's too late or not yours. */
export async function unstash(db: Db, actorId: string, trashId: string): Promise<TrashTable[] | null> {
  const row = await db.query.trash.findFirst({ where: and(eq(schema.trash.id, trashId), eq(schema.trash.actorId, actorId)) });
  if (!row || row.expiresAt < new Date().toISOString()) return null;
  const entries = JSON.parse(row.payload) as Entry[];
  const restored: TrashTable[] = [];
  for (const e of entries) {
    const table = TABLES[e.table] as SQLiteTable | undefined;
    if (!table || !e.rows.length) continue;
    // Skip any row that has come back some other way, so Undo never duplicates.
    const idCol = (table as unknown as { id: SQLiteColumn }).id;
    const ids = e.rows.map((r) => String(r.id));
    const existing = await db.select({ id: idCol }).from(table).where(inArray(idCol, ids));
    const have = new Set(existing.map((x) => String((x as { id: unknown }).id)));
    const rows = e.rows.filter((r) => !have.has(String(r.id)));
    if (rows.length) await db.insert(table).values(rows as never);
    restored.push(e.table);
  }
  await db.delete(schema.trash).where(eq(schema.trash.id, trashId));
  return restored;
}
