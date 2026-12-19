"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { assert, isPeopleTeam, requireUser, type CurrentUser } from "@/lib/auth";
import { formObject, run, UserError } from "@/lib/action";
import { getFmt } from "@/lib/org";
import { approvableEmployeeIds, audit, notify } from "@/lib/queries";
import { week, weekDays, weekOf } from "@/lib/timesheets";
import { addDays, newId } from "@/lib/utils";

const MAX_DAY = 24 * 60;

function refresh() {
  revalidatePath("/timesheets");
  revalidatePath("/approvals");
}

async function startOf(raw: string) {
  const fmt = await getFmt();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new UserError("Pick a week.");
  return weekOf(raw, fmt.cfg.weekStart);
}

async function editableSheet(user: CurrentUser, start: string) {
  const db = await getDb();
  const { sheet } = await week(user.id, start);
  if (sheet && (sheet.status === "submitted" || sheet.status === "approved"))
    throw new UserError(sheet.status === "approved" ? "This week is approved and locked." : "This week is submitted. Recall it to make changes.");
  if (sheet) return sheet;
  const id = newId("ts");
  await db.insert(schema.timesheets).values({ id, employeeId: user.id, weekStart: start }).onConflictDoNothing();
  return (await week(user.id, start)).sheet!;
}

/** Set one cell (project × day). 0 or null clears it. */
export async function saveCell(weekStart: string, projectId: string, date: string, minutes: number | null) {
  return run(async (t) => {
    const user = await requireUser();
    const start = await startOf(weekStart);
    if (!weekDays(start).includes(date)) throw new UserError(t("That day isn't in this week."));
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 0 || minutes > MAX_DAY)) throw new UserError(t("Enter hours like 7.5 or 7:30."));
    const db = await getDb();
    const project = await db.query.projects.findFirst({ where: eq(schema.projects.id, projectId) });
    if (!project || !project.active) throw new UserError(t("That project isn't open for time."));
    const sheet = await editableSheet(user, start);
    if (!minutes) {
      await db
        .delete(schema.timeEntries)
        .where(and(eq(schema.timeEntries.timesheetId, sheet.id), eq(schema.timeEntries.projectId, projectId), eq(schema.timeEntries.date, date)));
      return { message: undefined };
    }
    const [{ others }] = await db
      .select({ others: sql<number>`coalesce(sum(${schema.timeEntries.minutes}), 0)` })
      .from(schema.timeEntries)
      .where(and(eq(schema.timeEntries.timesheetId, sheet.id), eq(schema.timeEntries.date, date), sql`${schema.timeEntries.projectId} != ${projectId}`));
    if (Number(others) + minutes > MAX_DAY) throw new UserError(t("That's more than 24 hours in one day."));
    await db
      .insert(schema.timeEntries)
      .values({ id: newId("te"), timesheetId: sheet.id, projectId, date, minutes })
      .onConflictDoUpdate({ target: [schema.timeEntries.timesheetId, schema.timeEntries.projectId, schema.timeEntries.date], set: { minutes } });
    return { message: undefined };
  });
}

export async function copyLastWeek(weekStart: string) {
  return run(async (t) => {
    const user = await requireUser();
    const start = await startOf(weekStart);
    const prev = await week(user.id, addDays(start, -7));
    if (!prev.entries.length) throw new UserError(t("Nothing logged last week to copy."));
    const sheet = await editableSheet(user, start);
    const db = await getDb();
    const active = new Set((await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.active, true))).map((p) => p.id));
    const rows = prev.entries
      .filter((e) => active.has(e.projectId))
      .map((e) => ({ id: newId("te"), timesheetId: sheet.id, projectId: e.projectId, date: addDays(e.date, 7), minutes: e.minutes }));
    for (const r of rows)
      await db
        .insert(schema.timeEntries)
        .values(r)
        .onConflictDoUpdate({ target: [schema.timeEntries.timesheetId, schema.timeEntries.projectId, schema.timeEntries.date], set: { minutes: r.minutes } });
    refresh();
    return { message: t("Copied {n} entries from last week.", { n: rows.length }) };
  });
}

export async function submitWeek(weekStart: string) {
  return run(async (t) => {
    const user = await requireUser();
    const start = await startOf(weekStart);
    const { sheet, entries } = await week(user.id, start);
    if (!sheet || !entries.length) throw new UserError(t("Log some time before submitting."));
    if (sheet.status === "submitted" || sheet.status === "approved") throw new UserError(t("Already submitted."));
    const db = await getDb();
    await db
      .update(schema.timesheets)
      .set({ status: "submitted", submittedAt: new Date().toISOString(), note: null })
      .where(eq(schema.timesheets.id, sheet.id));
    if (user.managerId) await notify(user.managerId, "{name} submitted a timesheet", { name: user.name }, "/timesheets?review=1");
    await audit(user.id, "timesheet.submit", "timesheet", sheet.id);
    refresh();
    return { message: user.managerId ? t("Submitted to your manager.") : t("Submitted.") };
  });
}

export async function recallWeek(weekStart: string) {
  return run(async (t) => {
    const user = await requireUser();
    const start = await startOf(weekStart);
    const { sheet } = await week(user.id, start);
    if (!sheet || sheet.status !== "submitted") throw new UserError(t("Only a submitted week can be recalled."));
    const db = await getDb();
    await db.update(schema.timesheets).set({ status: "draft", submittedAt: null }).where(eq(schema.timesheets.id, sheet.id));
    refresh();
    return { message: t("Recalled. Edit and submit again.") };
  });
}

export async function decideTimesheet(id: string, decision: "approve" | "reject", note?: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const sheet = await db.query.timesheets.findFirst({ where: eq(schema.timesheets.id, id) });
    if (!sheet || sheet.status !== "submitted") throw new UserError(t("This timesheet was already handled."));
    assert(sheet.employeeId !== user.id, t("You can't approve your own timesheet."));
    const ids = await approvableEmployeeIds(user);
    assert(!ids || ids.includes(sheet.employeeId), t("Only their manager or the People team can approve this."));
    if (decision === "reject" && (!note || note.trim().length < 4)) throw new UserError(t("Say what needs fixing."));
    await db
      .update(schema.timesheets)
      .set({
        status: decision === "approve" ? "approved" : "rejected",
        decidedBy: user.id,
        decidedAt: new Date().toISOString(),
        note: note?.slice(0, 300) ?? null,
      })
      .where(eq(schema.timesheets.id, id));
    await notify(
      sheet.employeeId,
      decision === "approve" ? "Your timesheet was approved" : "Your timesheet needs changes",
      null,
      `/timesheets?week=${sheet.weekStart}`,
    );
    await audit(user.id, `timesheet.${decision}`, "timesheet", id);
    refresh();
    return { message: decision === "approve" ? t("Approved.") : t("Sent back with your note.") };
  });
}

export async function approveAll(ids: string[]) {
  return run(async (t) => {
    let n = 0;
    for (const id of ids.slice(0, 100)) if ((await decideTimesheet(id, "approve")).ok) n++;
    return { message: t("Approved {n} timesheets.", { n }) };
  });
}

const projectSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(12),
  client: z.string().trim().max(80).optional(),
  billable: z.enum(["on"]).optional(),
});

export async function saveProject(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(isPeopleTeam(user) || user.role === "manager", t("Only managers and the People team set up projects."));
    const v = projectSchema.parse(formObject(fd));
    const db = await getDb();
    const code = v.code.toUpperCase();
    const clash = await db.query.projects.findFirst({ where: eq(schema.projects.code, code) });
    if (clash && clash.id !== v.id) throw new UserError(t("Another project already uses code {code}.", { code }));
    const row = { name: v.name, code, client: v.client || null, billable: !!v.billable };
    if (v.id) {
      const p = await db.query.projects.findFirst({ where: eq(schema.projects.id, v.id) });
      assert(!!p && (isPeopleTeam(user) || p.ownerId === user.id), t("Only the project owner or the People team can edit it."));
      await db.update(schema.projects).set(row).where(eq(schema.projects.id, v.id));
    } else await db.insert(schema.projects).values({ id: newId("prj"), ...row, ownerId: user.id, hue: Math.floor(Math.random() * 360) });
    await audit(user.id, v.id ? "project.update" : "project.create", "project", v.id ?? code);
    refresh();
    return { message: t("Project saved.") };
  });
}

export async function setProjectActive(id: string, active: boolean) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const p = await db.query.projects.findFirst({ where: eq(schema.projects.id, id) });
    assert(!!p && (isPeopleTeam(user) || p.ownerId === user.id), t("Only the project owner or the People team can change it."));
    await db.update(schema.projects).set({ active }).where(eq(schema.projects.id, id));
    refresh();
    return { message: active ? t("Reopened for time.") : t("Closed for new time.") };
  });
}
