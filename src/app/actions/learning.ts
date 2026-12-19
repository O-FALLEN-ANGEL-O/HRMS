"use server";

import { throttle } from "@/lib/ratelimit";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { assert, isPeopleTeam, requireUser } from "@/lib/auth";
import { formObject, run, UserError } from "@/lib/action";
import { parseAudience } from "@/lib/feed";
import { assign, overdueFor } from "@/lib/learning";
import { getFmt } from "@/lib/org";
import { audit, notify } from "@/lib/queries";
import { newId } from "@/lib/utils";

function refresh() {
  revalidatePath("/learning", "layout");
  revalidatePath("/home");
}

const courseSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(2000).optional(),
  url: z
    .string()
    .trim()
    .max(500)
    .optional()
    .refine((u) => !u || /^https:\/\//i.test(u), "Links must start with https://"),
  minutes: z.coerce.number().int().min(1).max(600),
  dueDays: z.coerce.number().int().min(1).max(365),
  renewMonths: z.coerce.number().int().min(0).max(60),
  mandatory: z.enum(["on"]).optional(),
  autoAssign: z.enum(["on"]).optional(),
  audience: z.string().max(4000),
});

export async function createCourse(_: unknown, fd: FormData) {
  return run<{ id: string }>(async (t) => {
    const user = await requireUser();
    await throttle("slow", "createCourse", user.id);
    assert(isPeopleTeam(user), t("Only the People team creates courses."));
    const v = courseSchema.parse(formObject(fd));
    const aud = parseAudience(v.audience);
    if (!aud.all && !aud.departments?.length && !aud.offices?.length && !aud.roles?.length) throw new UserError(t("Pick who should take it."));
    const id = newId("crs");
    const db = await getDb();
    await db.insert(schema.courses).values({
      id,
      title: v.title,
      description: v.description ?? "",
      url: v.url || null,
      minutes: v.minutes,
      dueDays: v.dueDays,
      renewMonths: v.renewMonths,
      mandatory: !!v.mandatory,
      autoAssign: !!v.autoAssign,
      audience: JSON.stringify(aud),
      createdBy: user.id,
    });
    const course = (await db.query.courses.findFirst({ where: eq(schema.courses.id, id) }))!;
    const n = await assign(course, (await getFmt()).today());
    const people = await db
      .select({ employeeId: schema.courseAssignments.employeeId })
      .from(schema.courseAssignments)
      .where(eq(schema.courseAssignments.courseId, id));
    for (const p of people)
      await notify(p.employeeId, course.mandatory ? "Required training: {title}" : "New course for you: {title}", { title: course.title }, `/learning/${id}`);
    await audit(user.id, "course.create", "course", id, { assigned: n });
    refresh();
    return { message: t("Course created and assigned to {n} people.", { n }), data: { id } };
  });
}

export async function startCourse(courseId: string) {
  const user = await requireUser();
  const db = await getDb();
  await db
    .update(schema.courseAssignments)
    .set({ startedAt: new Date().toISOString() })
    .where(and(eq(schema.courseAssignments.courseId, courseId), eq(schema.courseAssignments.employeeId, user.id)));
}

export async function completeCourse(courseId: string, reflection?: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const a = await db.query.courseAssignments.findFirst({
      where: and(eq(schema.courseAssignments.courseId, courseId), eq(schema.courseAssignments.employeeId, user.id)),
    });
    if (!a) throw new UserError(t("This course isn't assigned to you."));
    if (a.completedAt) return { message: t("Already completed.") };
    await db
      .update(schema.courseAssignments)
      .set({ completedAt: new Date().toISOString(), startedAt: a.startedAt ?? new Date().toISOString(), reflection: reflection?.trim().slice(0, 500) || null })
      .where(eq(schema.courseAssignments.id, a.id));
    await audit(user.id, "course.complete", "course", courseId);
    refresh();
    return { message: t("Nice work. Marked complete.") };
  });
}

export async function remindOverdue(courseId: string) {
  return run(async (t) => {
    const user = await requireUser();
    await throttle("slow", "remindOverdue", user.id);
    assert(isPeopleTeam(user), t("Only the People team sends course reminders."));
    const db = await getDb();
    const course = await db.query.courses.findFirst({ where: eq(schema.courses.id, courseId) });
    if (!course) throw new UserError(t("Not found."));
    const late = await overdueFor(courseId, (await getFmt()).today());
    for (const p of late) await notify(p.employeeId, "Overdue: {title}", { title: course.title }, `/learning/${courseId}`, { forceEmail: course.mandatory });
    await audit(user.id, "course.remind", "course", courseId, { n: late.length });
    return { message: t("Reminded {n} people.", { n: late.length }) };
  });
}

export async function archiveCourse(courseId: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(isPeopleTeam(user), t("Only the People team manages courses."));
    const db = await getDb();
    await db.update(schema.courses).set({ archived: true }).where(eq(schema.courses.id, courseId));
    refresh();
    return { message: t("Archived. Completions are kept.") };
  });
}
