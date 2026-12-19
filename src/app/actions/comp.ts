"use server";

import { throttle } from "@/lib/ratelimit";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { PAY_CHANGE_KINDS, type PayStep } from "@/db/schema";
import { assert, hasCompAccess, requireUser, type CurrentUser } from "@/lib/auth";
import { dateStr, formObject, run, UserError } from "@/lib/action";
import { approversFor, canDecideStep, cycleRows, KIND_LABEL, parseMatrix, parseRoute, routeFor, upcomingPay, type PayChange } from "@/lib/comp";
import { ADMIN_OVER_PCT, FLAG, plan, roundingStep, single } from "@/lib/comp/engine";
import { payAccess } from "@/lib/pay-access";
import { applyPayChange } from "@/lib/pay-apply";
import { sha256Hex } from "@/lib/password";
import { audit, notify } from "@/lib/queries";
import { getFmt, getOrg, todayFor } from "@/lib/org";
import { newId, safeJson } from "@/lib/utils";

const first = (name: string) => name.split(" ")[0]!;

function refresh() {
  revalidatePath("/pay", "layout");
  revalidatePath("/approvals");
}

async function subject(employeeId: string) {
  const db = await getDb();
  const emp = await db.query.employees.findFirst({ where: eq(schema.employees.id, employeeId) });
  if (!emp || emp.status === "exited") throw new UserError("Employee not found.");
  const pay = await db.query.salaryStructures.findFirst({ where: eq(schema.salaryStructures.employeeId, employeeId) });
  if (!pay) throw new UserError("This person has no salary on file yet.");
  return { emp, pay };
}

async function tellNext(step: PayStep | undefined, emp: { id: string; managerId: string | null; payConfidential: boolean; name: string }, changeId: string) {
  if (!step) return;
  for (const id of await approversFor(step, emp))
    await notify(id, "A pay change for {name} needs your approval", { name: emp.name }, `/pay?change=${changeId}`, { sensitive: true });
}

/* ---------------- Raises and promotions ---------------- */

const proposeSchema = z.object({
  employeeId: z.string().min(1),
  kind: z.enum(PAY_CHANGE_KINDS),
  pct: z.coerce.number().min(0.1, "Enter the raise.").max(100, "That's more than double. Check the number."),
  effectiveFrom: dateStr,
  newTitle: z.string().max(120).optional(),
  newBandId: z.string().optional(),
  reason: z.string().min(10, "Say why, in a sentence or two.").max(1000),
});

export async function proposePayChange(_: unknown, fd: FormData) {
  return run<{ id: string }>(async (t) => {
    const user = await requireUser();
    await throttle("slow", "proposePayChange", user.id);
    const v = proposeSchema.parse(formObject(fd));
    const access = await payAccess(user);
    assert(access.canPropose(v.employeeId), t("You can propose raises only for people in your team, or with compensation access."));
    const { emp, pay } = await subject(v.employeeId);
    const db = await getDb();
    const open = await db.query.payChanges.findFirst({ where: and(eq(schema.payChanges.employeeId, emp.id), eq(schema.payChanges.status, "pending")) });
    if (open) throw new UserError(t("There's already a pay change waiting for {name}.", { name: first(emp.name) }));
    const band = v.newBandId ? await db.query.payBands.findFirst({ where: eq(schema.payBands.id, v.newBandId) }) : null;
    if (v.newBandId && !band) throw new UserError(t("Pick a pay band."));
    if (v.kind === "promotion" && !v.newTitle) throw new UserError(t("A promotion needs the new title."));
    // Build on any approved change that hasn't taken effect yet (e.g. a promotion next month).
    const base = (await upcomingPay([emp.id])).get(emp.id)?.pay ?? pay.annualPay;
    const r = await single({ pay: base, mid: band?.mid, min: band?.min, max: band?.max, proposedPct: v.pct }, roundingStep(pay.currency));
    const route = await routeFor(user, emp, v.pct);
    const id = newId("pc");
    await db.insert(schema.payChanges).values({
      id,
      employeeId: emp.id,
      kind: v.kind,
      currentPay: base,
      proposedPay: r.newPay,
      currency: pay.currency,
      pct: Math.round(((r.newPay - base) / base) * 10000) / 100,
      effectiveFrom: v.effectiveFrom,
      newTitle: v.newTitle || null,
      newBandId: band?.id ?? null,
      reason: v.reason,
      route: JSON.stringify(route),
      proposedBy: user.id,
      trail: JSON.stringify([{ by: user.id, step: "proposed", at: new Date().toISOString() }]),
    });
    await audit(user.id, "pay.propose", "employee", emp.id, { change: id, kind: v.kind });
    if (!route.length) {
      const change = (await db.query.payChanges.findFirst({ where: eq(schema.payChanges.id, id) }))!;
      await approve(user, change, null);
      refresh();
      return { message: t("Approved and applied. {name} will be told privately.", { name: first(emp.name) }), data: { id } };
    }
    await tellNext(route[0], emp, id);
    refresh();
    const flagged = r.flags & FLAG.aboveMax ? ` ${t("Note: this puts them above the top of their band.")}` : "";
    return { message: t("Sent for approval.") + flagged, data: { id } };
  });
}

/** Final approval: new salary (with arrears if backdated), title and band, a letter, and private notes. */
async function approve(user: CurrentUser, change: PayChange, note: string | null) {
  const db = await getDb();
  const { emp } = await subject(change.employeeId);
  const fmt = await getFmt();
  const org = await getOrg();
  const today = await todayFor(user);
  const due = change.effectiveFrom <= today;
  const res = due ? await applyPayChange(change, user.id, today.slice(0, 7)) : null;
  const band = change.newBandId ? await db.query.payBands.findFirst({ where: eq(schema.payBands.id, change.newBandId) }) : null;
  const currentBand = band ?? (emp.bandId ? await db.query.payBands.findFirst({ where: eq(schema.payBands.id, emp.bandId) }) : null);
  const lines = [
    `${org.name}`,
    fmt.date(new Date().toISOString().slice(0, 10), { day: "numeric", month: "long", year: "numeric" }),
    "",
    `Dear ${first(emp.name)},`,
    "",
    change.kind === "promotion"
      ? `We're delighted to confirm your promotion to ${change.newTitle}, effective ${fmt.date(change.effectiveFrom, { day: "numeric", month: "long", year: "numeric" })}.`
      : `We're pleased to confirm a change to your pay, effective ${fmt.date(change.effectiveFrom, { day: "numeric", month: "long", year: "numeric" })}.`,
    "",
    `New annual pay: ${fmt.money(change.proposedPay, change.currency)}`,
    `Previous annual pay: ${fmt.money(change.currentPay, change.currency)}`,
    `Increase: ${change.pct.toFixed(1)}%`,
    ...(currentBand
      ? [
          `Pay band: ${currentBand.name} (${currentBand.level}), ${fmt.money(currentBand.min, currentBand.currency)} to ${fmt.money(currentBand.max, currentBand.currency)}`,
        ]
      : []),
    ...(res ? [`Arrears of ${fmt.money(res.arrears, change.currency)} for ${res.months} month(s) already paid will be added to your next payslip.`] : []),
    "",
    "Your pay is confidential. Everything else in your terms of employment stays the same.",
    "",
    "Thank you for your work.",
    "",
    `${org.name} People team`,
  ];
  const body = lines.join("\n");
  const letterId = newId("doc");
  await db.insert(schema.documents).values({
    id: letterId,
    title: `${change.kind === "promotion" ? "Promotion" : "Increment"} letter — ${emp.name}`,
    kind: "payroll",
    employeeId: emp.id,
    uploadedBy: user.id,
    mime: "text/plain",
    size: new TextEncoder().encode(body).length,
    body,
    sha256: await sha256Hex(body),
    audience: "employee",
    containsPay: true,
  });
  const trail = safeJson<unknown[]>(change.trail, []);
  trail.push({ by: user.id, step: "approved", at: new Date().toISOString(), note });
  await db
    .update(schema.payChanges)
    .set({
      status: "approved",
      route: "[]",
      lastApproverId: user.id,
      decidedAt: new Date().toISOString(),
      decisionNote: note,
      letterId,
      trail: JSON.stringify(trail),
    })
    .where(eq(schema.payChanges.id, change.id));
  await audit(user.id, "pay.approve", "employee", emp.id, { change: change.id });
  await notify(
    emp.id,
    change.kind === "promotion" ? "Congratulations! Your promotion letter is ready" : "Your pay change letter is ready",
    null,
    `/documents/${letterId}`,
    { sensitive: true },
  );
  if (change.proposedBy !== user.id)
    await notify(change.proposedBy, "The pay change for {name} was approved", { name: emp.name }, `/pay?change=${change.id}`, { sensitive: true });
}

export async function decidePayChange(id: string, decision: "approve" | "reject", note?: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const change = await db.query.payChanges.findFirst({ where: eq(schema.payChanges.id, id) });
    if (!change || change.status !== "pending") throw new UserError(t("This pay change was already decided."));
    const { emp } = await subject(change.employeeId);
    const route = parseRoute(change);
    assert(await canDecideStep(user, route[0], change, emp), t("This step isn't yours to approve."));
    if (decision === "reject") {
      if (!note || note.trim().length < 5) throw new UserError(t("Say why, so the proposer knows what to change."));
      const trail = safeJson<unknown[]>(change.trail, []);
      trail.push({ by: user.id, step: "rejected", at: new Date().toISOString(), note });
      await db
        .update(schema.payChanges)
        .set({
          status: "rejected",
          lastApproverId: user.id,
          decidedAt: new Date().toISOString(),
          decisionNote: note.slice(0, 500),
          trail: JSON.stringify(trail),
        })
        .where(eq(schema.payChanges.id, id));
      await audit(user.id, "pay.reject", "employee", emp.id, { change: id });
      await notify(change.proposedBy, "The pay change for {name} was not approved", { name: emp.name }, `/pay?change=${id}`, { sensitive: true });
      refresh();
      return { message: t("Rejected. {name} has been told.", { name: "The proposer" }) };
    }
    // Drop this step and any later ones this same person could approve, so nobody signs twice.
    const rest = route.slice(1);
    while (rest.length && (await canDecideStep(user, rest[0], { ...change, lastApproverId: null }, emp))) rest.shift();
    if (!rest.length) {
      await approve(user, change, note ?? null);
      refresh();
      return { message: t("Approved and applied. {name} will get the letter privately.", { name: first(emp.name) }) };
    }
    const trail = safeJson<unknown[]>(change.trail, []);
    trail.push({ by: user.id, step: route[0], at: new Date().toISOString(), note: note ?? null });
    await db
      .update(schema.payChanges)
      .set({ route: JSON.stringify(rest), lastApproverId: user.id, trail: JSON.stringify(trail) })
      .where(eq(schema.payChanges.id, id));
    await tellNext(rest[0], emp, id);
    await audit(user.id, "pay.approve_step", "employee", emp.id, { change: id, step: route[0] });
    refresh();
    return { message: t("Approved. Sent on to the next approver.") };
  });
}

export async function cancelPayChange(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const change = await db.query.payChanges.findFirst({ where: eq(schema.payChanges.id, id) });
    if (!change || change.status !== "pending") throw new UserError(t("This pay change was already decided."));
    assert(change.proposedBy === user.id || user.role === "admin", t("Only the person who proposed it can withdraw it."));
    await db.update(schema.payChanges).set({ status: "cancelled", decidedAt: new Date().toISOString() }).where(eq(schema.payChanges.id, id));
    refresh();
    return { message: t("Withdrawn.") };
  });
}

/* ---------------- Pay bands ---------------- */

const bandSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().min(2).max(60),
    level: z.string().min(1).max(10),
    country: z.string().length(2),
    min: z.coerce.number().positive(),
    mid: z.coerce.number().positive(),
    max: z.coerce.number().positive(),
  })
  .refine((b) => b.min < b.mid && b.mid < b.max, { message: "Minimum, midpoint and maximum must go up in that order.", path: ["mid"] });

export async function saveBand(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(hasCompAccess(user), t("Only people with compensation access manage pay bands."));
    const v = bandSchema.parse(formObject(fd));
    const org = await getOrg();
    const currency = org.offices.find((o) => o.country === v.country)?.currency ?? org.currency;
    const db = await getDb();
    const row = { name: v.name, level: v.level.toUpperCase(), country: v.country, currency, min: v.min, mid: v.mid, max: v.max };
    if (v.id) await db.update(schema.payBands).set(row).where(eq(schema.payBands.id, v.id));
    else await db.insert(schema.payBands).values({ id: newId("band"), ...row });
    await audit(user.id, v.id ? "band.update" : "band.create", "band", v.id ?? row.level);
    refresh();
    return { message: t("Band saved.") };
  });
}

export async function deleteBand(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(hasCompAccess(user), t("Only people with compensation access manage pay bands."));
    const db = await getDb();
    const used = await db.query.employees.findFirst({ where: eq(schema.employees.bandId, id), columns: { id: true } });
    if (used) throw new UserError(t("People are still in this band. Move them first."));
    await db.delete(schema.payBands).where(eq(schema.payBands.id, id));
    refresh();
    return { message: t("Band removed.") };
  });
}

export async function setBand(employeeId: string, bandId: string | null) {
  return run(async (t) => {
    const user = await requireUser();
    assert((await payAccess(user)).canEdit(employeeId), t("Only people with compensation access set pay bands."));
    const db = await getDb();
    const emp = await db.query.employees.findFirst({ where: eq(schema.employees.id, employeeId) });
    if (!emp || emp.status === "exited") throw new UserError(t("Employee not found."));
    if (bandId) {
      const band = await db.query.payBands.findFirst({ where: eq(schema.payBands.id, bandId) });
      if (!band) throw new UserError(t("That band no longer exists."));
      const org = await getOrg();
      const country = (emp.officeId ? org.officeById.get(emp.officeId)?.country : undefined) ?? org.country;
      if (band.country !== country) throw new UserError(t("Pick a band for the country they work in."));
    }
    if ((emp.bandId ?? null) === bandId) return { message: t("Band updated.") };
    await db.update(schema.employees).set({ bandId }).where(eq(schema.employees.id, employeeId));
    await audit(user.id, "band.assign", "employee", employeeId, { from: emp.bandId ?? null, to: bandId });
    refresh();
    revalidatePath(`/people/${employeeId}`);
    return { message: t("Band updated.") };
  });
}

/* ---------------- Merit cycles ---------------- */

const cycleSchema = z.object({
  name: z.string().min(3).max(80),
  country: z.string().length(2),
  budgetPct: z.coerce.number().min(0).max(50),
  effectiveFrom: dateStr,
  reviewCycle: z.string().max(40).optional(),
  matrix: z.string(),
});

export async function createCycle(_: unknown, fd: FormData) {
  return run<{ id: string }>(async (t) => {
    const user = await requireUser();
    assert(hasCompAccess(user), t("Only people with compensation access run merit reviews."));
    const v = cycleSchema.parse(formObject(fd));
    const org = await getOrg();
    const currency = org.offices.find((o) => o.country === v.country)?.currency ?? org.currency;
    const id = newId("cyc");
    const db = await getDb();
    await db.insert(schema.compCycles).values({
      id,
      name: v.name,
      country: v.country,
      currency,
      budgetPct: v.budgetPct,
      effectiveFrom: v.effectiveFrom,
      reviewCycle: v.reviewCycle || null,
      matrix: JSON.stringify(parseMatrix(v.matrix)),
      createdBy: user.id,
    });
    await audit(user.id, "cycle.create", "cycle", id);
    refresh();
    return { message: t("Merit review created. Open it when managers should start."), data: { id } };
  });
}

export async function setCycleStatus(id: string, status: "draft" | "open") {
  return run(async (t) => {
    const user = await requireUser();
    assert(hasCompAccess(user), t("Only people with compensation access run merit reviews."));
    const db = await getDb();
    const cycle = await db.query.compCycles.findFirst({ where: eq(schema.compCycles.id, id) });
    if (!cycle || cycle.status === "released") throw new UserError(t("This review is already released."));
    await db.update(schema.compCycles).set({ status }).where(eq(schema.compCycles.id, id));
    if (status === "open") {
      const managers = await db
        .select({ id: schema.employees.id })
        .from(schema.employees)
        .innerJoin(schema.offices, eq(schema.employees.officeId, schema.offices.id))
        .where(and(eq(schema.offices.country, cycle.country), eq(schema.employees.role, "manager"), eq(schema.employees.status, "active")));
      for (const m of managers) await notify(m.id, "{name} is open: propose raises for your team", { name: cycle.name }, `/pay/cycles/${id}`);
    }
    refresh();
    return { message: status === "open" ? t("Open. Managers have been told.") : t("Back to draft.") };
  });
}

export async function saveCycleEntry(cycleId: string, employeeId: string, pct: number | null, note?: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const cycle = await db.query.compCycles.findFirst({ where: eq(schema.compCycles.id, cycleId) });
    if (!cycle || cycle.status !== "open") throw new UserError(t("This review isn't open for proposals."));
    assert((await payAccess(user)).canPropose(employeeId), t("You can propose only for your own team."));
    if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) throw new UserError(t("Enter a raise between 0 and 100%."));
    await db
      .insert(schema.cycleEntries)
      .values({ id: newId("ce"), cycleId, employeeId, proposedPct: pct, note: note?.slice(0, 300) || null, proposedBy: user.id })
      .onConflictDoUpdate({
        target: [schema.cycleEntries.cycleId, schema.cycleEntries.employeeId],
        set: { proposedPct: pct, note: note?.slice(0, 300) || null, proposedBy: user.id, updatedAt: new Date().toISOString() },
      });
    return { message: t("Saved.") };
  });
}

/**
 * Release a merit review: everyone's raise (the manager's number, or the guideline
 * when they left it blank) is applied on the cycle's date, with a letter each and a
 * private note. Raises above 15% need an admin to release.
 */
export async function releaseCycle(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(hasCompAccess(user), t("Only people with compensation access release merit reviews."));
    const db = await getDb();
    const cycle = await db.query.compCycles.findFirst({ where: eq(schema.compCycles.id, id) });
    if (!cycle || cycle.status !== "open") throw new UserError(t("Open the review before releasing it."));
    const rows = await cycleRows(user, cycle);
    const res = await plan(
      rows.map((r) => ({ pay: r.pay, min: r.band?.min, mid: r.band?.mid, max: r.band?.max, rating: r.rating, proposedPct: r.proposedPct })),
      parseMatrix(cycle.matrix),
      roundingStep(cycle.currency),
    );
    if (res.maxPct > ADMIN_OVER_PCT && user.role !== "admin")
      throw new UserError(t("Some raises are above {n}%. An admin has to release this review.", { n: ADMIN_OVER_PCT }));
    const pending = await db
      .select({ employeeId: schema.payChanges.employeeId })
      .from(schema.payChanges)
      .where(and(eq(schema.payChanges.status, "pending"), inArray(schema.payChanges.employeeId, rows.map((r) => r.id).concat(""))));
    const busy = new Set(pending.map((p) => p.employeeId));
    let applied = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]!;
      const out = res.rows[i]!;
      if (out.pct <= 0 || busy.has(r.id)) continue;
      const changeId = newId("pc");
      await db.insert(schema.payChanges).values({
        id: changeId,
        employeeId: r.id,
        kind: "merit",
        currentPay: r.pay,
        proposedPay: out.newPay,
        currency: cycle.currency,
        pct: Math.round(((out.newPay - r.pay) / r.pay) * 10000) / 100,
        effectiveFrom: cycle.effectiveFrom,
        reason: `${cycle.name}${r.note ? `: ${r.note}` : ""}`,
        route: "[]",
        proposedBy: user.id,
        cycleId: cycle.id,
        trail: JSON.stringify([{ by: user.id, step: "released", at: new Date().toISOString() }]),
      });
      const change = (await db.query.payChanges.findFirst({ where: eq(schema.payChanges.id, changeId) }))!;
      await approve(user, change, null);
      applied++;
    }
    await db.update(schema.compCycles).set({ status: "released", releasedAt: new Date().toISOString() }).where(eq(schema.compCycles.id, id));
    await audit(user.id, "cycle.release", "cycle", id, { applied, spendPct: res.spendPct });
    refresh();
    return { message: t("Released: {n} raises applied and letters sent privately.", { n: applied }) };
  });
}
