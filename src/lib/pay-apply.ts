import "server-only";
import { and, eq, gte, isNull, lte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { newId } from "./utils";

/**
 * Change someone's salary: history row, new structure, and arrears for months
 * already paid at the old rate when the change is backdated. Used by the salary
 * editor and by approved raises, so both behave the same.
 */
export async function applySalary(opts: {
  employeeId: string;
  annualPay: number;
  currency: string;
  effectiveFrom: string;
  reason: string | null;
  byId: string;
  /** Next payroll month, YYYY-MM, where arrears land. */
  nextMonth: string;
  options?: string;
}): Promise<{ arrears: number; months: number } | null> {
  const db = await getDb();
  const before = await db.query.salaryStructures.findFirst({ where: eq(schema.salaryStructures.employeeId, opts.employeeId) });
  if (!before || before.annualPay !== opts.annualPay || before.effectiveFrom !== opts.effectiveFrom)
    await db.insert(schema.salaryRevisions).values({
      id: newId("rev"),
      employeeId: opts.employeeId,
      effectiveFrom: opts.effectiveFrom,
      annualPay: opts.annualPay,
      previousPay: before?.annualPay ?? null,
      currency: opts.currency,
      reason: opts.reason?.slice(0, 200) || null,
      createdBy: opts.byId,
    });
  let result: { arrears: number; months: number } | null = null;
  if (before && opts.annualPay > before.annualPay && before.currency === opts.currency) {
    const paid = await db
      .select({ month: schema.payrollRuns.month })
      .from(schema.payslips)
      .innerJoin(schema.payrollRuns, eq(schema.payslips.runId, schema.payrollRuns.id))
      .where(
        and(
          eq(schema.payslips.employeeId, opts.employeeId),
          eq(schema.payrollRuns.status, "finalized"),
          gte(schema.payrollRuns.month, opts.effectiveFrom.slice(0, 7)),
        ),
      );
    if (paid.length) {
      const amount = Math.round(((opts.annualPay - before.annualPay) / 12) * paid.length * 100) / 100;
      await db.insert(schema.payrollAdjustments).values({
        id: newId("adj"),
        employeeId: opts.employeeId,
        month: opts.nextMonth,
        kind: "arrears",
        label: `Arrears (${paid.length} month${paid.length === 1 ? "" : "s"})`,
        amount,
        currency: opts.currency,
        taxable: true,
        createdBy: opts.byId,
      });
      result = { arrears: amount, months: paid.length };
    }
  }
  const options = opts.options ?? before?.options ?? "{}";
  await db
    .insert(schema.salaryStructures)
    .values({ employeeId: opts.employeeId, annualPay: opts.annualPay, currency: opts.currency, options, effectiveFrom: opts.effectiveFrom })
    .onConflictDoUpdate({
      target: schema.salaryStructures.employeeId,
      set: { annualPay: opts.annualPay, currency: opts.currency, options, effectiveFrom: opts.effectiveFrom },
    });
  return result;
}

type Change = typeof schema.payChanges.$inferSelect;

/** Write an approved raise into payroll: salary (with arrears), new title and band. */
export async function applyPayChange(change: Change, byId: string, nextMonth: string) {
  const db = await getDb();
  const res = await applySalary({
    employeeId: change.employeeId,
    annualPay: change.proposedPay,
    currency: change.currency,
    effectiveFrom: change.effectiveFrom,
    reason: change.kind === "promotion" ? "Promotion" : change.cycleId ? "Merit review" : "Pay change",
    byId,
    nextMonth,
  });
  if (change.newTitle || change.newBandId)
    await db
      .update(schema.employees)
      .set({ ...(change.newTitle ? { title: change.newTitle } : {}), ...(change.newBandId ? { bandId: change.newBandId } : {}) })
      .where(eq(schema.employees.id, change.employeeId));
  await db.update(schema.payChanges).set({ appliedAt: new Date().toISOString() }).where(eq(schema.payChanges.id, change.id));
  return res;
}

/** Approved raises whose date has come. Called lazily (layout, payroll), like scheduled posts. */
export async function applyDuePayChanges(today: string) {
  const db = await getDb();
  const due = await db
    .select()
    .from(schema.payChanges)
    .where(and(eq(schema.payChanges.status, "approved"), isNull(schema.payChanges.appliedAt), lte(schema.payChanges.effectiveFrom, today)))
    .orderBy(schema.payChanges.effectiveFrom, schema.payChanges.createdAt)
    .limit(50);
  for (const c of due) await applyPayChange(c, c.lastApproverId ?? c.proposedBy, today.slice(0, 7));
  return due.length;
}
