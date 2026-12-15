"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, gte, inArray, lte, lt, ne, or } from "drizzle-orm";
import { z } from "zod";
import { getDb, insertChunks, schema } from "@/db/client";
import { assert, canRunPayroll, requireUser } from "@/lib/auth";
import { formObject, run, UserError } from "@/lib/action";
import { computePayslip, daysInMonth, validateRules, type PayrollRules } from "@/lib/payroll/engine";
import { presetFor } from "@/lib/payroll/presets";
import { payrollChecks, summarizePayroll } from "@/lib/ai";
import { audit, holidaysFor, leaveBalances, notify } from "@/lib/queries";
import { gratuity } from "@/lib/payroll/settlement";
import { payAccess } from "@/lib/pay-access";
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

/** How much of each loan has been recovered through finalized payslips. */
async function loanRepaidSoFar() {
  const db = await getDb();
  const rows = await db
    .select({ deductions: payslips.deductions })
    .from(payslips)
    .innerJoin(payrollRuns, eq(payslips.runId, payrollRuns.id))
    .where(eq(payrollRuns.status, "finalized"));
  const paid = new Map<string, number>();
  for (const r of rows)
    for (const l of JSON.parse(r.deductions) as { code: string; amount: number }[])
      if (l.code.startsWith("loan:")) paid.set(l.code.slice(5), (paid.get(l.code.slice(5)) ?? 0) + l.amount);
  return paid;
}

/* ---------------- One-off pay and loans ---------------- */

const adjSchema = z.object({
  employeeId: z.string().min(1),
  month: z.string().regex(/^\d{4}-\d{2}$/, "Pick a month."),
  kind: z.enum(["bonus", "arrears", "allowance", "encashment", "gratuity", "deduction"]),
  label: z.string().trim().min(2, "Describe it.").max(80),
  amount: z.coerce.number().positive("Enter an amount.").max(100_000_000),
  taxable: z.enum(["on"]).optional(),
});

export async function addAdjustment(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canRunPayroll(user), t("Only HR and admins can change pay."));
    const v = adjSchema.parse(formObject(fd));
    const db = await getDb();
    const emp = await db.query.employees.findFirst({ where: eq(employees.id, v.employeeId) });
    if (!emp) throw new UserError(t("Employee not found."));
    assert((await payAccess(user)).canEdit(emp.id), t("Only admins can change this person's pay."));
    const office = emp.officeId ? await db.query.offices.findFirst({ where: eq(offices.id, emp.officeId) }) : undefined;
    const currency = office?.currency ?? (await getOrg()).currency;
    const done = await db.query.payrollRuns.findFirst({
      where: and(eq(payrollRuns.month, v.month), eq(payrollRuns.country, office?.country ?? ""), eq(payrollRuns.status, "finalized")),
    });
    if (done) throw new UserError(t("{month} payroll is already finalized. Add it to a later month.", { month: v.month }));
    await db.insert(schema.payrollAdjustments).values({
      id: newId("adj"),
      employeeId: emp.id,
      month: v.month,
      kind: v.kind,
      label: v.label,
      amount: v.amount,
      currency,
      taxable: v.kind === "deduction" ? false : !!v.taxable,
      createdBy: user.id,
    });
    await audit(user.id, "payroll.adjustment", "employee", emp.id, { kind: v.kind, amount: v.amount, month: v.month });
    revalidatePath(`/people/${emp.id}`);
    return { message: t("Added to {month} payroll. Re-run the draft to include it.", { month: v.month }) };
  });
}

export async function deleteAdjustment(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canRunPayroll(user), t("Only HR and admins can change pay."));
    const db = await getDb();
    const a = await db.query.payrollAdjustments.findFirst({ where: eq(schema.payrollAdjustments.id, id) });
    if (!a) throw new UserError(t("Not found."));
    assert((await payAccess(user)).canEdit(a.employeeId), t("Only admins can change this person's pay."));
    await db.delete(schema.payrollAdjustments).where(eq(schema.payrollAdjustments.id, id));
    revalidatePath(`/people/${a.employeeId}`);
    return { message: t("Removed.") };
  });
}

const loanSchema = z.object({
  employeeId: z.string().min(1),
  kind: z.enum(["loan", "advance"]),
  principal: z.coerce.number().positive("Enter the amount.").max(100_000_000),
  instalment: z.coerce.number().positive("Enter the monthly instalment."),
  startMonth: z.string().regex(/^\d{4}-\d{2}$/, "Pick the first month."),
  note: z.string().max(200).optional(),
});

export async function addLoan(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canRunPayroll(user), t("Only HR and admins can give loans."));
    const v = loanSchema.parse(formObject(fd));
    if (v.instalment > v.principal) throw new UserError(t("The instalment can't be more than the amount."));
    const db = await getDb();
    const emp = await db.query.employees.findFirst({ where: eq(employees.id, v.employeeId) });
    if (!emp) throw new UserError(t("Employee not found."));
    assert((await payAccess(user)).canEdit(emp.id), t("Only admins can change this person's pay."));
    const office = emp.officeId ? await db.query.offices.findFirst({ where: eq(offices.id, emp.officeId) }) : undefined;
    await db
      .insert(schema.loans)
      .values({ id: newId("loan"), ...v, note: v.note || null, currency: office?.currency ?? (await getOrg()).currency, createdBy: user.id });
    await notify(
      emp.id,
      "A {kind} of {amount} was recorded; {instalment} a month is recovered from pay from {month}",
      { kind: v.kind, amount: v.principal, instalment: v.instalment, month: v.startMonth },
      "/payroll",
      { sensitive: true },
    );
    await audit(user.id, "payroll.loan", "employee", emp.id, { principal: v.principal });
    revalidatePath(`/people/${emp.id}`);
    return { message: t("Recorded. Instalments come off each payroll from {month}.", { month: v.startMonth }) };
  });
}

export async function closeLoan(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canRunPayroll(user), t("Only HR and admins can change loans."));
    const db = await getDb();
    const l = await db.query.loans.findFirst({ where: eq(schema.loans.id, id) });
    if (!l) throw new UserError(t("Not found."));
    assert((await payAccess(user)).canEdit(l.employeeId), t("Only admins can change this person's pay."));
    await db.update(schema.loans).set({ status: "closed" }).where(eq(schema.loans.id, id));
    revalidatePath(`/people/${l.employeeId}`);
    return { message: t("Loan closed.") };
  });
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
    const [adjustments, activeLoans, loanPaid] = await Promise.all([
      db.select().from(schema.payrollAdjustments).where(eq(schema.payrollAdjustments.month, m)),
      db
        .select()
        .from(schema.loans)
        .where(and(eq(schema.loans.status, "active"), lte(schema.loans.startMonth, m))),
      loanRepaidSoFar(),
    ]);
    const [people, structures, unpaidLeave, approvedExp, holidayLists] = await Promise.all([
      db
        .select()
        .from(employees)
        .where(
          and(
            // People who left during this month still get their final pay.
            or(ne(employees.status, "exited"), gte(employees.exitOn, first)),
            lte(employees.joinedOn, last),
            inArray(employees.officeId, officeIds),
          ),
        ),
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
      const mine = adjustments.filter((a) => a.employeeId === p.id);
      const extraEarnings = mine
        .filter((a) => a.kind !== "deduction")
        .map((a) => ({ code: `adj:${a.id}`, label: a.label, amount: convert(a.amount, a.currency, rules.currency, org.currency, org.fx), taxable: a.taxable }));
      const extraDeductions = [
        ...mine
          .filter((a) => a.kind === "deduction")
          .map((a) => ({ code: `adj:${a.id}`, label: a.label, amount: convert(a.amount, a.currency, rules.currency, org.currency, org.fx) })),
        ...activeLoans
          .filter((l) => l.employeeId === p.id)
          .map((l) => {
            const left = l.principal - (loanPaid.get(l.id) ?? 0);
            return {
              code: `loan:${l.id}`,
              label: l.kind === "advance" ? "Salary advance recovery" : "Loan instalment",
              amount: convert(Math.max(0, Math.min(l.instalment, left)), l.currency, rules.currency, org.currency, org.fx),
            };
          })
          .filter((x) => x.amount > 0),
      ];
      const slip = computePayslip(rules, {
        annualPay: annual,
        daysInPeriod: dim,
        unpaidDays: Math.min(unpaid, dim),
        reimbursements: reimb,
        options: safeJson(s.options, {}),
        extraEarnings,
        extraDeductions,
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
    assert((await payAccess(user)).canEdit(emp.id), t("Only admins can change this person's pay."));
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
    const before = await db.query.salaryStructures.findFirst({ where: eq(salaryStructures.employeeId, emp.id) });
    if (!before || before.annualPay !== v.annualPay || before.effectiveFrom !== v.effectiveFrom)
      await db.insert(schema.salaryRevisions).values({
        id: newId("rev"),
        employeeId: emp.id,
        effectiveFrom: v.effectiveFrom,
        annualPay: v.annualPay,
        previousPay: before?.annualPay ?? null,
        currency,
        reason: String(raw.reason ?? "").slice(0, 200) || null,
        createdBy: user.id,
      });
    // Backdated raise: pay the difference for months already paid as arrears next payroll.
    let arrearsNote = "";
    if (before && v.annualPay > before.annualPay && before.currency === currency) {
      const paidMonths = await db
        .select({ month: payrollRuns.month })
        .from(payslips)
        .innerJoin(payrollRuns, eq(payslips.runId, payrollRuns.id))
        .where(and(eq(payslips.employeeId, emp.id), eq(payrollRuns.status, "finalized"), gte(payrollRuns.month, v.effectiveFrom.slice(0, 7))));
      if (paidMonths.length) {
        const amount = Math.round(((v.annualPay - before.annualPay) / 12) * paidMonths.length * 100) / 100;
        const next = (await todayFor(user)).slice(0, 7);
        await db.insert(schema.payrollAdjustments).values({
          id: newId("adj"),
          employeeId: emp.id,
          month: next,
          kind: "arrears",
          label: `Arrears (${paidMonths.length} month${paidMonths.length === 1 ? "" : "s"})`,
          amount,
          currency,
          taxable: true,
          createdBy: user.id,
        });
        arrearsNote = ` ${t("Arrears of {amount} added to {month} payroll.", { amount: (await getFmt()).money(amount, currency), month: next })}`;
      }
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
    return { message: t("Salary saved.") + arrearsNote };
  });
}

/* ---------------- Full and final settlement ---------------- */

/** What someone leaving is owed and owes. People team only. */
export async function finalSettlement(employeeId: string) {
  const user = await requireUser();
  if (!canRunPayroll(user) || !(await payAccess(user)).canEdit(employeeId)) return null;
  const db = await getDb();
  const org = await getOrg();
  const emp = await db.query.employees.findFirst({ where: eq(employees.id, employeeId) });
  if (!emp) return null;
  const office = emp.officeId ? org.officeById.get(emp.officeId) : undefined;
  const country = office?.country ?? org.country;
  const currency = office?.currency ?? org.currency;
  const today = await todayFor(user);
  const exitOn = emp.exitOn ?? today;
  const [salary, rules, balances, openExpenses, loans, repaid, existing] = await Promise.all([
    db.query.salaryStructures.findFirst({ where: eq(salaryStructures.employeeId, emp.id) }),
    rulesFor(country, currency),
    leaveBalances(emp.id, exitOn.slice(0, 4), country),
    db
      .select()
      .from(expenses)
      .where(and(eq(expenses.employeeId, emp.id), inArray(expenses.status, ["pending", "approved"]))),
    db
      .select()
      .from(schema.loans)
      .where(and(eq(schema.loans.employeeId, emp.id), eq(schema.loans.status, "active"))),
    loanRepaidSoFar(),
    db
      .select()
      .from(schema.payrollAdjustments)
      .where(and(eq(schema.payrollAdjustments.employeeId, emp.id), inArray(schema.payrollAdjustments.kind, ["encashment", "gratuity"]))),
  ]);
  const monthly = salary ? convert(salary.annualPay, salary.currency, currency, org.currency, org.fx) / 12 : 0;
  const slip = salary ? computePayslip(rules, { annualPay: monthly * 12, daysInPeriod: 30, options: safeJson(salary.options, {}) }) : null;
  const basic = slip?.earnings.find((l) => l.code === "basic")?.amount ?? slip?.gross ?? 0;
  const daily = monthly / 30;
  const years = Math.max(0, (Date.parse(exitOn) - Date.parse(emp.joinedOn)) / (365.25 * 86_400_000));
  const encash = balances
    .filter((b) => b.encashable && b.remaining > 0)
    .map((b) => ({ type: b.name, days: b.remaining, amount: Math.round(b.remaining * daily * 100) / 100 }));
  const g = gratuity(country, basic, years);
  const loanLeft = loans.map((l) => ({ id: l.id, kind: l.kind, left: Math.max(0, l.principal - (repaid.get(l.id) ?? 0)), currency: l.currency }));
  return {
    emp: { id: emp.id, name: emp.name, code: emp.code, title: emp.title, status: emp.status, joinedOn: emp.joinedOn, exitOn, hasExitDate: !!emp.exitOn },
    country,
    currency,
    monthly,
    daily,
    years,
    finalMonth: exitOn.slice(0, 7),
    encash,
    gratuity: g,
    expenses: openExpenses.map((x) => ({ id: x.id, title: x.description ?? x.category, amount: x.amount, currency: x.currency, status: x.status })),
    loans: loanLeft,
    alreadyAdded: existing.filter((a) => a.month >= exitOn.slice(0, 7)).length > 0,
  };
}

export async function addSettlementToPayroll(employeeId: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(canRunPayroll(user), t("Only HR and admins can settle pay."));
    const s = await finalSettlement(employeeId);
    if (!s) throw new UserError(t("Employee not found."));
    if (s.alreadyAdded) throw new UserError(t("The settlement is already in {month} payroll.", { month: s.finalMonth }));
    const db = await getDb();
    const done = await db.query.payrollRuns.findFirst({
      where: and(eq(payrollRuns.month, s.finalMonth), eq(payrollRuns.country, s.country), eq(payrollRuns.status, "finalized")),
    });
    const month = done ? (await todayFor(user)).slice(0, 7) : s.finalMonth;
    const rows: (typeof schema.payrollAdjustments.$inferInsert)[] = [];
    const base = { employeeId, month, currency: s.currency, createdBy: user.id };
    for (const e of s.encash)
      if (e.amount > 0)
        rows.push({ ...base, id: newId("adj"), kind: "encashment", label: `Leave encashment: ${e.type} (${e.days} days)`, amount: e.amount, taxable: true });
    if (s.gratuity.amount > 0)
      rows.push({
        ...base,
        id: newId("adj"),
        kind: "gratuity",
        label: "Gratuity",
        amount: s.gratuity.amount,
        taxable: s.country !== "IN" && s.country !== "AE",
      });
    for (const l of s.loans)
      if (l.left > 0)
        rows.push({
          ...base,
          id: newId("adj"),
          kind: "deduction",
          label: l.kind === "advance" ? "Salary advance balance" : "Loan balance",
          amount: l.left,
          taxable: false,
          currency: l.currency,
        });
    if (rows.length) await db.insert(schema.payrollAdjustments).values(rows);
    if (s.loans.length)
      await db
        .update(schema.loans)
        .set({ status: "closed" })
        .where(
          inArray(
            schema.loans.id,
            s.loans.map((l) => l.id),
          ),
        );
    await audit(user.id, "payroll.settlement", "employee", employeeId, { month, items: rows.length });
    revalidatePath(`/payroll/settlement/${employeeId}`);
    return { message: t("Added {n} items to {month} payroll. Run the draft to see the final payslip.", { n: rows.length, month }) };
  });
}
