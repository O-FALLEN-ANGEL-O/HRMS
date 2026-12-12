"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { z } from "zod";
import { getDb, insertChunks, schema } from "@/db/client";
import { assert, canManageRoster, isPeopleTeam, requireUser, type CurrentUser } from "@/lib/auth";
import { dateStr, formObject, run, timeStr, UserError } from "@/lib/action";
import { audit, notify } from "@/lib/queries";
import { getFmt, todayFor } from "@/lib/org";
import { addDays, newId } from "@/lib/utils";

const { shifts, rosterEntries, shiftSwaps, employees } = schema;

function refresh() {
  revalidatePath("/shifts");
  revalidatePath("/home");
  revalidatePath("/approvals");
}

/** People this user may plan shifts for: everyone for the People team, direct reports for managers. */
async function plannableIds(user: CurrentUser): Promise<Set<string> | null> {
  if (isPeopleTeam(user)) return null;
  const db = await getDb();
  const rows = await db.select({ id: employees.id }).from(employees).where(eq(employees.managerId, user.id));
  return new Set(rows.map((r) => r.id));
}

async function assertCanPlan(user: CurrentUser, ids: string[], t: (s: string) => string) {
  assert(canManageRoster(user), t("Only managers and the People team plan shifts."));
  const allowed = await plannableIds(user);
  if (allowed) for (const id of ids) assert(allowed.has(id), t("You can only plan shifts for your own team."));
}

/* ---------------- Shift templates ---------------- */

const shiftSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Name the shift.").max(40),
  code: z
    .string()
    .trim()
    .min(1, "Add a short code.")
    .max(3)
    .transform((s) => s.toUpperCase()),
  start: timeStr,
  end: timeStr,
  breakMinutes: z.coerce.number().int().min(0).max(240),
  officeId: z.string().optional(),
  hue: z.coerce.number().int().min(0).max(359).optional(),
});

export async function saveShift(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canManageRoster(user), t("Only managers and the People team plan shifts."));
    const v = shiftSchema.parse(formObject(fd));
    if (v.start === v.end) throw new UserError(t("A shift can't start and end at the same time."));
    const db = await getDb();
    const values = { name: v.name, code: v.code, start: v.start, end: v.end, breakMinutes: v.breakMinutes, officeId: v.officeId || null, hue: v.hue ?? 210 };
    if (v.id) await db.update(shifts).set(values).where(eq(shifts.id, v.id));
    else await db.insert(shifts).values({ id: newId("sh"), ...values });
    await audit(user.id, "shift.save", "shift", v.id ?? v.code);
    refresh();
    return { message: t("Shift saved.") };
  });
}

export async function archiveShift(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canManageRoster(user), t("Only managers and the People team plan shifts."));
    const db = await getDb();
    await db.update(shifts).set({ archived: true }).where(eq(shifts.id, id));
    refresh();
    return { message: t("Shift archived. Past rosters keep it.") };
  });
}

/* ---------------- Roster ---------------- */

/** Sets one person's shift on one day (null = day off; "clear" removes the entry). */
export async function setRoster(employeeId: string, date: string, shiftId: string | null | "clear") {
  return run(async (t) => {
    const user = await requireUser();
    await assertCanPlan(user, [employeeId], t);
    dateStr.parse(date);
    const db = await getDb();
    const existing = await db.query.rosterEntries.findFirst({ where: and(eq(rosterEntries.employeeId, employeeId), eq(rosterEntries.date, date)) });
    if (shiftId === "clear") {
      if (existing) await db.delete(rosterEntries).where(eq(rosterEntries.id, existing.id));
    } else {
      if (shiftId) {
        const s = await db.query.shifts.findFirst({ where: eq(shifts.id, shiftId) });
        if (!s || s.archived) throw new UserError(t("That shift isn't available."));
      }
      const now = new Date().toISOString();
      await db
        .insert(rosterEntries)
        .values({ id: newId("ro"), employeeId, date, shiftId, published: false, updatedBy: user.id })
        .onConflictDoUpdate({ target: [rosterEntries.employeeId, rosterEntries.date], set: { shiftId, updatedBy: user.id, updatedAt: now } });
      // Changing a day that was already published tells the person right away.
      if (existing?.published && existing.shiftId !== shiftId) {
        const fmt = await getFmt();
        await notify(employeeId, "Your shift on {date} changed", { date: fmt.date(date) }, "/shifts");
      }
    }
    refresh();
    return {};
  });
}

/** Copies a week's roster for these people onto the following week, as a draft. */
export async function copyWeek(fromStart: string, employeeIds: string[]) {
  return run(async (t) => {
    const user = await requireUser();
    dateStr.parse(fromStart);
    await assertCanPlan(user, employeeIds, t);
    const db = await getDb();
    const source = await db
      .select()
      .from(rosterEntries)
      .where(and(inArray(rosterEntries.employeeId, employeeIds), gte(rosterEntries.date, fromStart), lt(rosterEntries.date, addDays(fromStart, 7))));
    if (!source.length) throw new UserError(t("There's nothing planned that week to copy."));
    const toStart = addDays(fromStart, 7);
    await db.batch([
      db
        .delete(rosterEntries)
        .where(and(inArray(rosterEntries.employeeId, employeeIds), gte(rosterEntries.date, toStart), lt(rosterEntries.date, addDays(toStart, 7)))),
      ...insertChunks(
        db,
        rosterEntries,
        source.map((r) => ({ id: newId("ro"), employeeId: r.employeeId, date: addDays(r.date, 7), shiftId: r.shiftId, published: false, updatedBy: user.id })),
      ),
    ]);
    refresh();
    return { message: t("Copied {n} days to next week as a draft.", { n: source.length }) };
  });
}

/** Publishes a week for these people and tells each of them. */
export async function publishWeek(start: string, employeeIds: string[]) {
  return run(async (t) => {
    const user = await requireUser();
    dateStr.parse(start);
    await assertCanPlan(user, employeeIds, t);
    const db = await getDb();
    const range = and(inArray(rosterEntries.employeeId, employeeIds), gte(rosterEntries.date, start), lt(rosterEntries.date, addDays(start, 7)));
    const drafts = await db
      .select({ employeeId: rosterEntries.employeeId })
      .from(rosterEntries)
      .where(and(range, eq(rosterEntries.published, false)));
    if (!drafts.length) throw new UserError(t("Nothing new to publish for that week."));
    await db.update(rosterEntries).set({ published: true }).where(range);
    const fmt = await getFmt();
    for (const id of new Set(drafts.map((d) => d.employeeId)))
      await notify(id, "Your shifts for the week of {date} are published", { date: fmt.date(start) }, "/shifts");
    await audit(user.id, "roster.publish", "roster", start, { people: employeeIds.length });
    refresh();
    return { message: t("Published. {n} people notified.", { n: new Set(drafts.map((d) => d.employeeId)).size }) };
  });
}

/* ---------------- Swaps ---------------- */

const swapSchema = z.object({ date: dateStr, withId: z.string().min(1, "Choose a colleague."), reason: z.string().trim().min(3, "Add a reason.").max(300) });

export async function requestSwap(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    const v = swapSchema.parse(formObject(fd));
    if (v.withId === user.id) throw new UserError(t("Choose a colleague."));
    if (v.date < (await todayFor(user))) throw new UserError(t("Pick a day from today onwards."));
    const db = await getDb();
    const [mine, theirs, colleague, open] = await Promise.all([
      db.query.rosterEntries.findFirst({
        where: and(eq(rosterEntries.employeeId, user.id), eq(rosterEntries.date, v.date), eq(rosterEntries.published, true)),
      }),
      db.query.rosterEntries.findFirst({
        where: and(eq(rosterEntries.employeeId, v.withId), eq(rosterEntries.date, v.date), eq(rosterEntries.published, true)),
      }),
      db.query.employees.findFirst({ where: eq(employees.id, v.withId) }),
      db.query.shiftSwaps.findFirst({ where: and(eq(shiftSwaps.requesterId, user.id), eq(shiftSwaps.date, v.date), eq(shiftSwaps.status, "pending")) }),
    ]);
    if (!mine?.shiftId) throw new UserError(t("You don't have a published shift that day."));
    if (!colleague || colleague.status === "exited") throw new UserError(t("That person doesn't exist."));
    if (theirs?.shiftId === mine.shiftId) throw new UserError(t("You're both on the same shift that day."));
    if (open) throw new UserError(t("You already have a swap waiting for that day."));
    const id = newId("sw");
    await db.insert(shiftSwaps).values({ id, requesterId: user.id, date: v.date, withId: v.withId, reason: v.reason });
    const fmt = await getFmt();
    await notify(v.withId, "{name} asked to swap shifts with you on {date}", { name: user.name.split(" ")[0]!, date: fmt.date(v.date) }, "/shifts");
    refresh();
    return { message: t("Sent to {name}. Once they agree, your manager approves it.", { name: colleague.name.split(" ")[0]! }) };
  });
}

/** The colleague accepts or declines a swap. */
export async function respondSwap(id: string, accept: boolean) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const s = await db.query.shiftSwaps.findFirst({ where: eq(shiftSwaps.id, id) });
    if (!s || s.withId !== user.id || s.status !== "pending" || s.colleagueAccepted) throw new UserError(t("This request was already handled."));
    const requester = await db.query.employees.findFirst({ where: eq(employees.id, s.requesterId) });
    const fmt = await getFmt();
    if (!accept) {
      await db.update(shiftSwaps).set({ status: "cancelled", decidedAt: new Date().toISOString() }).where(eq(shiftSwaps.id, id));
      await notify(s.requesterId, "{name} can't swap on {date}", { name: user.name.split(" ")[0]!, date: fmt.date(s.date) }, "/shifts");
      refresh();
      return { message: t("Declined.") };
    }
    await db.update(shiftSwaps).set({ colleagueAccepted: true }).where(eq(shiftSwaps.id, id));
    if (requester?.managerId)
      await notify(
        requester.managerId,
        "{a} and {b} want to swap shifts on {date}",
        { a: requester.name.split(" ")[0]!, b: user.name.split(" ")[0]!, date: fmt.date(s.date) },
        "/approvals",
      );
    refresh();
    return { message: t("Accepted. Their manager will approve it.") };
  });
}

export async function cancelSwap(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const s = await db.query.shiftSwaps.findFirst({ where: eq(shiftSwaps.id, id) });
    if (!s || s.requesterId !== user.id || s.status !== "pending") throw new UserError(t("This request was already handled."));
    await db.update(shiftSwaps).set({ status: "cancelled" }).where(eq(shiftSwaps.id, id));
    refresh();
    return { message: t("Swap request cancelled.") };
  });
}
