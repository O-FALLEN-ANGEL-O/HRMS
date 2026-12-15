import "server-only";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { PayStep } from "@/db/schema";
import { hasCompAccess, type CurrentUser } from "./auth";
import { delegatorsOf } from "./approvals";
import { ADMIN_OVER_PCT, DEFAULT_MATRIX, type Matrix } from "./comp/engine";
import { payAccess } from "./pay-access";
import { safeJson } from "./utils";

export type PayChange = typeof schema.payChanges.$inferSelect;
type Subject = { id: string; managerId: string | null; payConfidential: boolean };

export const parseRoute = (c: Pick<PayChange, "route">) => safeJson<PayStep[]>(c.route, []);
export const parseMatrix = (raw: string | null | undefined): Matrix => {
  const m = safeJson<Matrix>(raw, DEFAULT_MATRIX);
  return Array.isArray(m) && m.length === 5 && m.every((r) => Array.isArray(r) && r.length === 3) ? m : DEFAULT_MATRIX;
};

export async function skipLevelOf(emp: { managerId: string | null }) {
  if (!emp.managerId) return null;
  const db = await getDb();
  const m = await db.query.employees.findFirst({ where: eq(schema.employees.id, emp.managerId), columns: { managerId: true } });
  return m?.managerId ?? null;
}

/**
 * Who has to approve a raise, fixed when it's proposed:
 *  - proposed by a manager: their own manager (skip-level for the employee), then HR with compensation access;
 *  - proposed by HR with compensation access: no one else for normal raises;
 *  - above 15% or for someone with confidential pay: an admin as well.
 * Steps the proposer could approve themselves are left out.
 */
export async function routeFor(proposer: CurrentUser, emp: Subject, pct: number): Promise<PayStep[]> {
  const route: PayStep[] = [];
  const admin = proposer.role === "admin";
  const comp = hasCompAccess(proposer);
  if (!comp) {
    const skip = await skipLevelOf(emp);
    if (skip && skip !== proposer.id) route.push("skip");
    route.push("people");
  }
  if (!admin && (pct > ADMIN_OVER_PCT || emp.payConfidential)) route.push("admin");
  return route;
}

/** Can this user decide this step of a raise for this person? */
export async function canDecideStep(user: CurrentUser, step: PayStep | undefined, change: Pick<PayChange, "proposedBy" | "lastApproverId">, emp: Subject) {
  if (!step || user.id === emp.id || user.id === change.proposedBy || user.id === change.lastApproverId) return false;
  if (step === "admin") return user.role === "admin";
  if (step === "people") return (await payAccess(user)).canEdit(emp.id);
  // skip-level: the employee's manager's manager, their stand-in, or an admin.
  if (user.role === "admin") return true;
  const skip = await skipLevelOf(emp);
  return !!skip && (skip === user.id || (await delegatorsOf(user.id)).includes(skip));
}

/** The people to tell that a step is waiting for them. */
export async function approversFor(step: PayStep, emp: Subject): Promise<string[]> {
  const db = await getDb();
  if (step === "skip") {
    const skip = await skipLevelOf(emp);
    return skip ? [skip] : [];
  }
  const rows = await db
    .select({ id: schema.employees.id, role: schema.employees.role, compAccess: schema.employees.compAccess })
    .from(schema.employees)
    .where(and(ne(schema.employees.status, "exited"), inArray(schema.employees.role, ["admin", "hr"])));
  return rows
    .filter((r) => r.id !== emp.id)
    .filter((r) => (step === "admin" || emp.payConfidential ? r.role === "admin" : r.role === "admin" || r.compAccess))
    .map((r) => r.id);
}

/** Raises this user may see: ones they proposed, ones waiting for them, and with compensation access, all they can see. Pending raises are never shown to the person they're for. */
export async function visibleChanges(user: CurrentUser, limit = 100) {
  const db = await getDb();
  const access = await payAccess(user);
  const rows = await db
    .select({
      c: schema.payChanges,
      name: schema.employees.name,
      hue: schema.employees.hue,
      title: schema.employees.title,
      managerId: schema.employees.managerId,
      payConfidential: schema.employees.payConfidential,
    })
    .from(schema.payChanges)
    .innerJoin(schema.employees, eq(schema.payChanges.employeeId, schema.employees.id))
    .orderBy(desc(schema.payChanges.createdAt))
    .limit(500);
  const result: ((typeof rows)[number] & { canDecide: boolean; step: PayStep | null })[] = [];
  for (const r of rows) {
    const mine = r.c.employeeId === user.id;
    if (mine && r.c.status !== "approved") continue;
    const step = parseRoute(r.c)[0] ?? null;
    const subject = { id: r.c.employeeId, managerId: r.managerId, payConfidential: r.payConfidential };
    const canDecide = r.c.status === "pending" && (await canDecideStep(user, step ?? undefined, r.c, subject));
    if (
      mine ||
      r.c.proposedBy === user.id ||
      canDecide ||
      (access.canSee(r.c.employeeId) && (access.canEdit(r.c.employeeId) || access.isAbove(r.c.employeeId)))
    )
      result.push({ ...r, canDecide, step });
    if (result.length >= limit) break;
  }
  return result;
}

/**
 * Pay once already-approved changes take effect: the base for any new raise, so a
 * merit raise in April builds on a promotion approved for January instead of undoing it.
 */
export async function upcomingPay(ids: string[]) {
  const out = new Map<string, { pay: number; from: string }>();
  if (!ids.length) return out;
  const db = await getDb();
  const rows = await db
    .select({ employeeId: schema.payChanges.employeeId, pay: schema.payChanges.proposedPay, from: schema.payChanges.effectiveFrom })
    .from(schema.payChanges)
    .where(and(inArray(schema.payChanges.employeeId, ids), eq(schema.payChanges.status, "approved"), isNull(schema.payChanges.appliedAt)))
    .orderBy(desc(schema.payChanges.effectiveFrom));
  for (const r of rows) if (!out.has(r.employeeId)) out.set(r.employeeId, { pay: r.pay, from: r.from });
  return out;
}

/** Latest submitted rating per person (optionally for one review cycle). */
export async function ratings(ids: string[], cycle?: string | null) {
  if (!ids.length) return new Map<string, number>();
  const db = await getDb();
  const rows = await db
    .select({ employeeId: schema.reviews.employeeId, rating: schema.reviews.rating, cycle: schema.reviews.cycle, at: schema.reviews.createdAt })
    .from(schema.reviews)
    .where(and(inArray(schema.reviews.employeeId, ids), eq(schema.reviews.status, "submitted")))
    .orderBy(desc(schema.reviews.createdAt));
  const out = new Map<string, number>();
  for (const r of rows) if (r.rating && !out.has(r.employeeId) && (!cycle || r.cycle === cycle)) out.set(r.employeeId, r.rating);
  return out;
}

/** People in a merit cycle this user can propose for, with pay, band and rating. */
export async function cycleRows(user: CurrentUser, cycle: typeof schema.compCycles.$inferSelect) {
  const db = await getDb();
  const access = await payAccess(user);
  const people = await db
    .select({
      id: schema.employees.id,
      name: schema.employees.name,
      hue: schema.employees.hue,
      title: schema.employees.title,
      managerId: schema.employees.managerId,
      joinedOn: schema.employees.joinedOn,
      pay: schema.salaryStructures.annualPay,
      currency: schema.salaryStructures.currency,
      bandId: schema.employees.bandId,
      country: schema.offices.country,
    })
    .from(schema.employees)
    .innerJoin(schema.salaryStructures, eq(schema.salaryStructures.employeeId, schema.employees.id))
    .leftJoin(schema.offices, eq(schema.employees.officeId, schema.offices.id))
    .where(and(eq(schema.employees.status, "active"), eq(schema.offices.country, cycle.country), eq(schema.salaryStructures.currency, cycle.currency)))
    .orderBy(schema.employees.name);
  const eligible = people.filter((p) => p.joinedOn < cycle.effectiveFrom && access.canPropose(p.id));
  const ids = eligible.map((p) => p.id);
  const [bands, rate, entries, managers, upcoming] = await Promise.all([
    db.select().from(schema.payBands).where(eq(schema.payBands.country, cycle.country)),
    ratings(ids, cycle.reviewCycle),
    ids.length
      ? db
          .select()
          .from(schema.cycleEntries)
          .where(and(eq(schema.cycleEntries.cycleId, cycle.id), inArray(schema.cycleEntries.employeeId, ids)))
      : [],
    db.select({ id: schema.employees.id, name: schema.employees.name }).from(schema.employees),
    upcomingPay(ids),
  ]);
  const band = new Map(bands.map((b) => [b.id, b]));
  const entry = new Map(entries.map((e) => [e.employeeId, e]));
  const mgr = new Map(managers.map((m) => [m.id, m.name]));
  return eligible.map((p) => {
    const b = p.bandId ? band.get(p.bandId) : undefined;
    const e = entry.get(p.id);
    return {
      id: p.id,
      name: p.name,
      hue: p.hue,
      title: p.title,
      manager: p.managerId ? (mgr.get(p.managerId) ?? null) : null,
      pay: upcoming.get(p.id)?.pay ?? p.pay,
      band: b ? { id: b.id, name: b.name, level: b.level, min: b.min, mid: b.mid, max: b.max } : null,
      rating: rate.get(p.id) ?? null,
      proposedPct: e?.proposedPct ?? null,
      note: e?.note ?? null,
    };
  });
}

export const KIND_LABEL: Record<PayChange["kind"], string> = {
  merit: "Merit raise",
  promotion: "Promotion",
  adjustment: "Adjustment",
  market: "Market correction",
};
export const STEP_LABEL: Record<PayStep, string> = { skip: "Manager's manager", people: "HR (compensation)", admin: "Admin" };

/** Pending pay changes this user can decide now (for the Approvals badge and page). */
export async function payDecisionsFor(user: CurrentUser) {
  const db = await getDb();
  const rows = await db
    .select({ c: schema.payChanges, name: schema.employees.name, managerId: schema.employees.managerId, payConfidential: schema.employees.payConfidential })
    .from(schema.payChanges)
    .innerJoin(schema.employees, eq(schema.payChanges.employeeId, schema.employees.id))
    .where(eq(schema.payChanges.status, "pending"))
    .limit(200);
  const out = [];
  for (const r of rows)
    if (await canDecideStep(user, parseRoute(r.c)[0], r.c, { id: r.c.employeeId, managerId: r.managerId, payConfidential: r.payConfidential })) out.push(r);
  return out;
}
