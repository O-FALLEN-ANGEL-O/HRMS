"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, gte, inArray, lte, lt, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, insertChunks, schema } from "@/db/client";
import { assert, canRunPayroll, requireUser } from "@/lib/auth";
import { formObject, run, UserError } from "@/lib/action";
import { computePayslip, daysInMonth, validateRules, type PayrollRules } from "@/lib/payroll/engine";
import { presetFor } from "@/lib/payroll/presets";
import { payrollChecks, summarizePayroll } from "@/lib/ai";
import { audit, holidaysFor, notify } from "@/lib/queries";
import { getFmt, getOrg, todayFor } from "@/lib/org";
import { parseWeekend } from "@/lib/countries";
import { newId, safeJson, workingDays } from "@/lib/utils";

const { payrollRuns, payslips, employees, salaryStructures, leaveRequests, leaveTypes, expenses, offices, payrollRules } = schema;

const monthSchema = z.string().regex(/^\d{4}-\d{2}$/);

/** The company's rules for a country: its saved copy, else the built-in preset. */
export async function rulesFor(country: string, currency: string): Promise<PayrollRules> {
  const db = await getDb();
  const row = await db.query.payrollRules.findFirst({ where: eq(payrollRules.country, country) });
  return row ? (JSON.parse(row.rules) as PayrollRules) : presetFor(country, currency);
}

/** Converts between currencies through the company's reporting currency. */
function convert(amount: number, from: string, to: string, base: string, fx: Record<string, number>) {
  if (from === to) return amount;
  const toBase = from === base ? amount : amount * (fx[from] ?? NaN);
  const out = to === base ? toBase : toBase / (fx[to] ?? NaN);
  return Number.isFinite(out) ? out : 0;
}

export async function runPayroll(month: string, country: string) {
  return run<{ runId: string }>(async (t) => {
    const user = await requireUser();
    assert(canRunPayroll(user), t("Only HR and admins can run payroll."));
    const m = monthSchema.parse(month);
    const org = await getOrg();
    const countryOffices = org.offices.filter((o) => o.country === country);
    if (!countryOffices.length) throw new UserError(t("There's no office in that country."));
    if (m > (await todayFor(user)).slice(0, 7)) throw new UserError(t("You can't run payroll for a future month."));
    const db = await getDb();
    const fmt = await getFmt();
    const existing = await db.query.payrollRuns.findFirst({ where: and(eq(payrollRuns.month, m), eq(payrollRuns.country, country)) });
    if (existing?.status === "finalized") throw new UserError(t("{month} is already finalized for this country.", { month: fmt.month(m) }));
    const rules = await rulesFor(country, countryOffices[0]!.currency);

    const first = `${m}-01`;
    const last = `${m}-${String(daysInMonth(m)).padStart(2, "0")}`;
    const dim = daysInMonth(m);
    const officeIds = countryOffices.map((o) => o.id);
    const [people, structures, unpaidLeave, approvedExp, holidayLists] = await Promise.all([
      db
        .select()
        .from(employees)
        .where(and(ne(employees.status, "exited"), lte(employees.joinedOn, last), inArray(employees.officeId, officeIds))),
      db.select().from(salaryStructures),
      db
        .select({ employeeId: leaveRequests.employeeId, start: leaveRequests.startDate, end: leaveRequests.endDate, halfDay: leaveRequests.halfDay })
        .from(leaveRequests)
        .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
        .where(and(eq(leaveTypes.paid, false), eq(leaveRequests.status, "approved"), lte(leaveRequests.startDate, last), gte(leaveRequests.endDate, first))),
      db.select().from(expenses).where(eq(expenses.status, "approved")),
      Promise.all(countryOffices.map(async (o) => [o.id, (await holidaysFor(o)).filter((h) => !h.optional).map((h) => h.date)] as const)),
    ]);
    const holidaysByOffice = new Map(holidayLists);
    const weekendByOffice = new Map(countryOffices.map((o) => [o.id, parseWeekend(o.weekend)]));

    const prevRun = await db.query.payrollRuns.findFirst({
      where: and(lt(payrollRuns.month, m), eq(payrollRuns.country, country), eq(payrollRuns.status, "finalized")),
      orderBy: desc(payrollRuns.month),
    });
    const prevSlips = prevRun
      ? await db.select({ employeeId: payslips.employeeId, net: payslips.net }).from(payslips).where(eq(payslips.runId, prevRun.id))
      : [];

    const runId = existing?.id ?? newId("run");
    const rows = [];
    for (const p of people) {
      const s = structures.find((x) => x.employeeId === p.id);
      if (!s) continue;
      const hol = holidaysByOffice.get(p.officeId ?? "") ?? [];
      const weekend = weekendByOffice.get(p.officeId ?? "") ?? [0, 6];
      // Unpaid days: unpaid leave in the month, plus calendar days before joining / after exit.
      let unpaid = unpaidLeave
        .filter((l) => l.employeeId === p.id)
        .reduce((acc, l) => acc + (l.halfDay ? 0.5 : workingDays(l.start < first ? first : l.start, l.end > last ? last : l.end, hol, weekend)), 0);
      if (p.joinedOn > first) unpaid += Number(p.joinedOn.slice(8)) - 1;
      if (p.exitOn && p.exitOn < last) unpaid += dim - Number(p.exitOn.slice(8));
      const reimb = approvedExp
        .filter((e) => e.employeeId === p.id)
        .reduce((a, e) => a + convert(e.amount, e.currency, rules.currency, org.currency, org.fx), 0);
      const annual = convert(s.annualPay, s.currency, rules.currency, org.currency, org.fx);
      const slip = computePayslip(rules, {
        annualPay: annual,
        daysInPeriod: dim,
        unpaidDays: Math.min(unpaid, dim),
        reimbursements: reimb,
        options: safeJson(s.options, {}),
      });
      rows.push({
        id: newId("ps"),
        runId,
        employeeId: p.id,
        currency: rules.currency,
        daysInPeriod: slip.daysInPeriod,
        daysPayable: slip.daysPayable,
        earnings: JSON.stringify(slip.earnings),
        deductions: JSON.stringify(slip.deductions),
        employer: JSON.stringify(slip.employer),
        reimbursements: slip.reimbursements,
        gross: slip.gross,
        totalDeductions: slip.totalDeductions,
        net: slip.net,
        employerCost: slip.employerCost,
        name: p.name,
      });
    }
    if (!rows.length) throw new UserError(t("No one with a salary is on payroll in that country for that month."));

    const findings = payrollChecks(
      rows.map((r) => ({
        name: r.name,
        net: r.net,
        gross: r.gross,
        daysPayable: r.daysPayable,
        daysInMonth: dim,
        prevNet: prevSlips.find((x) => x.employeeId === r.employeeId)?.net ?? null,
      })),
    );
    const totals = {
      headcount: rows.length,
      gross: rows.reduce((a, r) => a + r.gross, 0),
      net: rows.reduce((a, r) => a + r.net, 0),
      prevNet: prevSlips.length ? prevSlips.reduce((a, r) => a + r.net, 0) : null,
    };
    const summary = await summarizePayroll(m, rules.currency, totals, findings);
    const review = JSON.stringify({ ...summary, findings, totals });

    // One transaction: replace the draft's payslips, or create the run with them.
    await db.batch([
      existing
        ? db.update(payrollRuns).set({ aiReview: review, currency: rules.currency }).where(eq(payrollRuns.id, runId))
        : db.insert(payrollRuns).values({ id: runId, month: m, country, currency: rules.currency, createdBy: user.id, aiReview: review }),
      db.delete(payslips).where(eq(payslips.runId, runId)),
      ...insertChunks(
        db,
        payslips,
        rows.map(({ name: _n, ...r }) => r),
      ),
    ]);
    await audit(user.id, "payroll.run", "payroll_run", runId, { month: m, country, headcount: rows.length });
    revalidatePath("/payroll");
    revalidatePath(`/payroll/${runId}`);
    return { message: t("Draft ready: {n} payslips, {net} net.", { n: rows.length, net: fmt.money(totals.net, rules.currency) }), data: { runId } };
  });
}

export async function finalizePayroll(runId: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canRunPayroll(user), t("Only HR and admins can finalize payroll."));
    const db = await getDb();
    const fmt = await getFmt();
    const r = await db.query.payrollRuns.findFirst({ where: eq(payrollRuns.id, runId) });
    if (!r) throw new UserError(t("Run not found."));
    if (r.status === "finalized") throw new UserError(t("Already finalized."));
    const review = r.aiReview ? (JSON.parse(r.aiReview) as { findings: { severity: string }[] }) : null;
    if (review?.findings.some((f) => f.severity === "error")) throw new UserError(t("Fix the payslips with errors before finalizing."));
    const slips = await db.select({ employeeId: payslips.employeeId, reimbursements: payslips.reimbursements }).from(payslips).where(eq(payslips.runId, runId));
    const paidExp = slips.filter((s) => s.reimbursements > 0).map((s) => s.employeeId);
    await db.batch([
      db.update(payrollRuns).set({ status: "finalized", finalizedAt: new Date().toISOString() }).where(eq(payrollRuns.id, runId)),
      db
        .update(expenses)
        .set({ status: "reimbursed" })
        .where(and(eq(expenses.status, "approved"), inArray(expenses.employeeId, paidExp.length ? paidExp : ["-"]))),
      ...insertChunks(
        db,
        schema.notifications,
        slips.map((s) => ({
          id: newId("nt"),
          employeeId: s.employeeId,
          title: "Your payslip for {month} is ready",
          vars: JSON.stringify({ month: fmt.month(r.month) }),
          href: "/payroll",
        })),
      ),
    ]);
    await audit(user.id, "payroll.finalize", "payroll_run", runId);
    revalidatePath("/payroll");
    revalidatePath(`/payroll/${runId}`);
    revalidatePath("/expenses");
    return { message: t("{month} finalized. {n} people notified.", { month: fmt.month(r.month), n: slips.length }) };
  });
}

export async function discardDraft(runId: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canRunPayroll(user), t("Only HR and admins can do this."));
    const db = await getDb();
    const r = await db.query.payrollRuns.findFirst({ where: eq(payrollRuns.id, runId) });
    if (!r || r.status !== "draft") throw new UserError(t("Only drafts can be discarded."));
    await db.delete(payrollRuns).where(eq(payrollRuns.id, runId));
    revalidatePath("/payroll");
    return { message: t("Draft discarded.") };
  });
}

/* ---------------- Rules and salaries ---------------- */

export async function saveRules(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canRunPayroll(user), t("Only HR and admins can change payroll rules."));
    const v = z.object({ country: z.string().regex(/^[A-Z]{2}$/), rules: z.string().min(2).max(50_000) }).parse(formObject(fd));
    let parsed: unknown;
    try {
      parsed = JSON.parse(v.rules);
    } catch {
      throw new UserError(t("That isn't valid JSON. Check for a missing comma or quote."));
    }
    const problems = validateRules(parsed);
    if ((parsed as PayrollRules).country !== v.country) problems.unshift(`country must stay ${v.country}.`);
    if (problems.length) throw new UserError(problems.join(" "));
    const db = await getDb();
    await db
      .insert(payrollRules)
      .values({ country: v.country, rules: JSON.stringify(parsed), updatedBy: user.id })
      .onConflictDoUpdate({ target: payrollRules.country, set: { rules: JSON.stringify(parsed), updatedBy: user.id, updatedAt: new Date().toISOString() } });
    await audit(user.id, "payroll.rules", "payroll_rules", v.country);
    revalidatePath("/settings/payroll");
    return { message: t("Payroll rules saved. The next run uses them.") };
  });
}

export async function resetRules(country: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canRunPayroll(user), t("Only HR and admins can change payroll rules."));
    const org = await getOrg();
    const office = org.offices.find((o) => o.country === country);
    if (!office) throw new UserError(t("There's no office in that country."));
    const db = await getDb();
    const rules = JSON.stringify(presetFor(country, office.currency));
    await db
      .insert(payrollRules)
      .values({ country, rules, updatedBy: user.id })
      .onConflictDoUpdate({ target: payrollRules.country, set: { rules, updatedBy: user.id, updatedAt: new Date().toISOString() } });
    await audit(user.id, "payroll.rules_reset", "payroll_rules", country);
    revalidatePath("/settings/payroll");
    return { message: t("Rules reset to the built-in starting point.") };
  });
}

export async function saveSalary(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canRunPayroll(user), t("Only HR and admins can change salaries."));
    const raw = formObject(fd);
    const v = z
      .object({
        employeeId: z.string(),
        annualPay: z.coerce.number().positive(t("Enter the annual pay.")).max(1_000_000_000),
        effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(raw);
    const db = await getDb();
    const emp = await db.query.employees.findFirst({ where: eq(employees.id, v.employeeId) });
    if (!emp) throw new UserError(t("Employee not found."));
    const office = emp.officeId ? await db.query.offices.findFirst({ where: eq(offices.id, emp.officeId) }) : undefined;
    const org = await getOrg();
    const currency = office?.currency ?? org.currency;
    const rules = await rulesFor(office?.country ?? org.country, currency);
    // Options are submitted as opt_<key>; checkboxes are absent when off.
    const options: Record<string, unknown> = {};
    for (const o of rules.options) {
      const val = raw[`opt_${o.key}`];
      options[o.key] = o.type === "boolean" ? val === "on" : o.type === "number" ? Number(val ?? o.default) : String(val ?? o.default);
    }
    await db
      .insert(salaryStructures)
      .values({ employeeId: emp.id, annualPay: v.annualPay, currency, options: JSON.stringify(options), effectiveFrom: v.effectiveFrom })
      .onConflictDoUpdate({
        target: salaryStructures.employeeId,
        set: { annualPay: v.annualPay, currency, options: JSON.stringify(options), effectiveFrom: v.effectiveFrom },
      });
    await audit(user.id, "salary.update", "employee", emp.id);
    revalidatePath(`/people/${emp.id}`);
    return { message: t("Salary saved.") };
  });
}
