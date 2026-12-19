import "server-only";
import { and, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { CurrentUser } from "./auth";
import { approvableEmployeeIds } from "./queries";
import { addDays } from "./utils";
export { parseHours, fmtMinutes } from "./hours";

/** First day of the week containing `date` (YYYY-MM-DD), for a week starting on `weekStart` (0 = Sunday). */
export function weekOf(date: string, weekStart: number) {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((dow - weekStart + 7) % 7));
}

export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

export async function week(employeeId: string, start: string) {
  const db = await getDb();
  const sheet = await db.query.timesheets.findFirst({ where: and(eq(schema.timesheets.employeeId, employeeId), eq(schema.timesheets.weekStart, start)) });
  const entries = sheet ? await db.select().from(schema.timeEntries).where(eq(schema.timeEntries.timesheetId, sheet.id)) : [];
  return { sheet: sheet ?? null, entries };
}

/** Submitted weeks this user can approve: their reports' (People team: everyone else's). */
export async function pendingTimesheets(user: CurrentUser) {
  const ids = await approvableEmployeeIds(user);
  if (ids && !ids.length) return [];
  const db = await getDb();
  const sheets = await db
    .select({ s: schema.timesheets, name: schema.employees.name, hue: schema.employees.hue, title: schema.employees.title })
    .from(schema.timesheets)
    .innerJoin(schema.employees, eq(schema.timesheets.employeeId, schema.employees.id))
    .where(and(eq(schema.timesheets.status, "submitted"), ids ? inArray(schema.timesheets.employeeId, ids) : ne(schema.timesheets.employeeId, user.id)))
    .orderBy(schema.timesheets.weekStart);
  if (!sheets.length) return [];
  const entries = await db
    .select({ timesheetId: schema.timeEntries.timesheetId, minutes: schema.timeEntries.minutes, project: schema.projects.name, code: schema.projects.code })
    .from(schema.timeEntries)
    .innerJoin(schema.projects, eq(schema.timeEntries.projectId, schema.projects.id))
    .where(
      inArray(
        schema.timeEntries.timesheetId,
        sheets.map((s) => s.s.id),
      ),
    );
  return sheets.map((s) => {
    const mine = entries.filter((e) => e.timesheetId === s.s.id);
    const byProject = new Map<string, number>();
    for (const e of mine) byProject.set(`${e.code} · ${e.project}`, (byProject.get(`${e.code} · ${e.project}`) ?? 0) + e.minutes);
    return { ...s, total: mine.reduce((a, e) => a + e.minutes, 0), byProject: [...byProject] };
  });
}

/** Approved and submitted hours per project for a date range (People team / project owners). */
export async function projectHours(from: string, to: string) {
  const db = await getDb();
  const rows = await db
    .select({ projectId: schema.timeEntries.projectId, minutes: schema.timeEntries.minutes, status: schema.timesheets.status })
    .from(schema.timeEntries)
    .innerJoin(schema.timesheets, eq(schema.timeEntries.timesheetId, schema.timesheets.id))
    .where(and(gte(schema.timeEntries.date, from), lte(schema.timeEntries.date, to), inArray(schema.timesheets.status, ["submitted", "approved"])));
  const out = new Map<string, { approved: number; submitted: number }>();
  for (const r of rows) {
    const v = out.get(r.projectId) ?? { approved: 0, submitted: 0 };
    if (r.status === "approved") v.approved += r.minutes;
    else v.submitted += r.minutes;
    out.set(r.projectId, v);
  }
  return out;
}
