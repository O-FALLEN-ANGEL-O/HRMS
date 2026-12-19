import "server-only";
import { and, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { CurrentUser } from "./auth";
import { activePeople, parseAudience, resolveAudience } from "./feed";
import { addDays, newId } from "./utils";

export type Course = typeof schema.courses.$inferSelect;

const monthsLater = (iso: string, n: number) => {
  const d = new Date(iso);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString();
};

/** Who a course is for right now (active people matching its audience). */
export async function audienceOf(course: Pick<Course, "audience" | "createdBy">) {
  // Course audiences include the author when they match (unlike posts).
  return resolveAudience(await activePeople(), parseAudience(course.audience), "__nobody__");
}

/** Give a course to everyone in its audience who doesn't have it yet. */
export async function assign(course: Course, today: string) {
  const db = await getDb();
  const ids = await audienceOf(course);
  if (!ids.length) return 0;
  const have = new Set(
    (await db.select({ id: schema.courseAssignments.employeeId }).from(schema.courseAssignments).where(eq(schema.courseAssignments.courseId, course.id))).map(
      (r) => r.id,
    ),
  );
  const rows = ids
    .filter((id) => !have.has(id))
    .map((employeeId) => ({ id: newId("ca"), courseId: course.id, employeeId, dueOn: addDays(today, course.dueDays) }));
  // Durable Object SQLite allows 100 bound variables per statement: 5 per row → 20 rows.
  for (let i = 0; i < rows.length; i += 20)
    await db
      .insert(schema.courseAssignments)
      .values(rows.slice(i, i + 20))
      .onConflictDoNothing();
  return rows.length;
}

/**
 * Keep one person's list current: courses set to auto-assign that now match them
 * (new joiners, team moves), and renewals that have come round again.
 */
export async function refreshFor(user: CurrentUser, today: string) {
  const db = await getDb();
  const auto = await db
    .select()
    .from(schema.courses)
    .where(and(eq(schema.courses.archived, false), eq(schema.courses.autoAssign, true)));
  if (auto.length) {
    const mine = new Set(
      (await db.select({ c: schema.courseAssignments.courseId }).from(schema.courseAssignments).where(eq(schema.courseAssignments.employeeId, user.id))).map(
        (r) => r.c,
      ),
    );
    const people = await activePeople();
    for (const c of auto)
      if (!mine.has(c.id) && resolveAudience(people, parseAudience(c.audience), "__nobody__").includes(user.id))
        await db
          .insert(schema.courseAssignments)
          .values({ id: newId("ca"), courseId: c.id, employeeId: user.id, dueOn: addDays(today, c.dueDays) })
          .onConflictDoNothing();
  }
  const done = await db
    .select({ a: schema.courseAssignments, renew: schema.courses.renewMonths, dueDays: schema.courses.dueDays })
    .from(schema.courseAssignments)
    .innerJoin(schema.courses, eq(schema.courseAssignments.courseId, schema.courses.id))
    .where(and(eq(schema.courseAssignments.employeeId, user.id), isNotNull(schema.courseAssignments.completedAt)));
  const now = new Date().toISOString();
  for (const d of done)
    if (d.renew > 0 && monthsLater(d.a.completedAt!, d.renew) <= now)
      await db
        .update(schema.courseAssignments)
        .set({ completedAt: null, startedAt: null, reflection: null, assignedAt: now, dueOn: addDays(today, d.dueDays) })
        .where(eq(schema.courseAssignments.id, d.a.id));
}

/** Completion per course for the people `ids` (null = everyone). */
export async function courseStats(ids: string[] | null, today: string) {
  const db = await getDb();
  const rows = await db
    .select({ courseId: schema.courseAssignments.courseId, done: schema.courseAssignments.completedAt, due: schema.courseAssignments.dueOn })
    .from(schema.courseAssignments)
    .where(ids ? inArray(schema.courseAssignments.employeeId, ids.length ? ids : [""]) : undefined);
  const out = new Map<string, { total: number; done: number; overdue: number }>();
  for (const r of rows) {
    const v = out.get(r.courseId) ?? { total: 0, done: 0, overdue: 0 };
    v.total++;
    if (r.done) v.done++;
    else if (r.due < today) v.overdue++;
    out.set(r.courseId, v);
  }
  return out;
}

/** Overdue, not completed (for reminders and the home card). */
export async function overdueFor(courseId: string, today: string) {
  const db = await getDb();
  return db
    .select({ employeeId: schema.courseAssignments.employeeId })
    .from(schema.courseAssignments)
    .where(and(eq(schema.courseAssignments.courseId, courseId), isNull(schema.courseAssignments.completedAt), lt(schema.courseAssignments.dueOn, today)));
}
