import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { canRunPayroll, getCurrentUser, isPeopleTeam } from "@/lib/auth";
import { approvableEmployeeIds, audit } from "@/lib/queries";
import { fileResponse, toCsv } from "@/lib/csv";
import { safeJson } from "@/lib/utils";
import { taxYearMonths, taxYearOf } from "@/lib/payroll/statement";
import type { PayLine } from "@/db/schema";

const month = (v: string | null) => (v && /^\d{4}-\d{2}$/.test(v) ? v : new Date().toISOString().slice(0, 7));

/**
 * Spreadsheet exports. People team: everything. Managers: their own team's
 * leave, attendance and expenses. Payroll files (register, bank transfer, PF
 * ECR, 24Q) need compensation access; confidential pay needs an admin.
 */
export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  const { kind } = await params;
  const q = new URL(req.url).searchParams;
  const db = await getDb();
  const s = schema;
  const people = isPeopleTeam(user);
  const scope = people ? null : await approvableEmployeeIds(user);
  if (!people && (!scope || !scope.length) && kind !== "leave") return new Response("Not allowed", { status: 403 });
  const names = new Map((await db.select({ id: s.employees.id, name: s.employees.name, code: s.employees.code }).from(s.employees)).map((e) => [e.id, e]));
  const who = (id: string) => ({ code: names.get(id)?.code ?? "", name: names.get(id)?.name ?? "" });
  const m = month(q.get("month"));

  if (kind === "people") {
    if (!people) return new Response("Not allowed", { status: 403 });
    const rows = await db.select().from(s.employees);
    const offices = new Map((await db.select().from(s.offices)).map((o) => [o.id, o.name]));
    const depts = new Map((await db.select().from(s.departments)).map((d) => [d.id, d.name]));
    await audit(user.id, "export.people", "company", "people");
    return fileResponse(
      toCsv(
        rows.map((e) => ({
          code: e.code,
          name: e.name,
          email: e.email,
          phone: e.phone,
          title: e.title,
          role: e.role,
          department: depts.get(e.departmentId ?? "") ?? "",
          office: offices.get(e.officeId ?? "") ?? "",
          manager: e.managerId ? (names.get(e.managerId)?.name ?? "") : "",
          employment: e.employmentType,
          status: e.status,
          joined_on: e.joinedOn,
          exit_on: e.exitOn,
        })),
      ),
      "people.csv",
    );
  }

  if (kind === "leave") {
    const ids = people ? null : [user.id, ...(scope ?? [])];
    const rows = await db
      .select({ r: s.leaveRequests, type: s.leaveTypes.name })
      .from(s.leaveRequests)
      .innerJoin(s.leaveTypes, eq(s.leaveRequests.leaveTypeId, s.leaveTypes.id))
      .where(
        and(lte(s.leaveRequests.startDate, `${m}-31`), gte(s.leaveRequests.endDate, `${m}-01`), ids ? inArray(s.leaveRequests.employeeId, ids) : undefined),
      );
    return fileResponse(
      toCsv(rows.map(({ r, type }) => ({ ...who(r.employeeId), type, from: r.startDate, to: r.endDate, days: r.days, status: r.status, reason: r.reason }))),
      `leave-${m}.csv`,
    );
  }

  if (kind === "attendance") {
    const rows = await db
      .select()
      .from(s.attendance)
      .where(and(gte(s.attendance.date, `${m}-01`), lte(s.attendance.date, `${m}-31`), scope ? inArray(s.attendance.employeeId, scope) : undefined));
    return fileResponse(
      toCsv(
        rows.map((a) => ({
          ...who(a.employeeId),
          date: a.date,
          check_in: a.checkIn,
          check_out: a.checkOut,
          hours: a.checkIn && a.checkOut ? Math.round(((Date.parse(a.checkOut) - Date.parse(a.checkIn)) / 3_600_000) * 100) / 100 : "",
          mode: a.mode,
        })),
      ),
      `attendance-${m}.csv`,
    );
  }

  if (kind === "expenses") {
    const rows = await db
      .select()
      .from(s.expenses)
      .where(and(gte(s.expenses.spentOn, `${m}-01`), lte(s.expenses.spentOn, `${m}-31`), scope ? inArray(s.expenses.employeeId, scope) : undefined));
    return fileResponse(
      toCsv(
        rows.map((e) => ({
          ...who(e.employeeId),
          spent_on: e.spentOn,
          category: e.category,
          amount: e.amount,
          currency: e.currency,
          status: e.status,
          description: e.description,
        })),
      ),
      `expenses-${m}.csv`,
    );
  }

  /* ---- Payroll files: everyone's pay, so compensation access ---- */
  if (!canRunPayroll(user)) return new Response("Payroll files need compensation access.", { status: 403 });
  // Confidential pay (founders, HR head) only leaves the system through an admin.
  const confidential = new Set((await db.select({ id: s.employees.id }).from(s.employees).where(eq(s.employees.payConfidential, true))).map((r) => r.id));
  const blocked = (ids: string[]) => user.role !== "admin" && ids.some((id) => confidential.has(id));
  const denied = () => new Response("This file includes confidential pay. Ask an admin to download it.", { status: 403 });
  if (kind === "24q") {
    // Form 24Q Annexure I (salary TDS) worksheet for one quarter of an Indian financial year.
    const fy = Number(q.get("fy")) || taxYearOf("IN", new Date().toISOString().slice(0, 7));
    const qtr = Math.min(4, Math.max(1, Number(q.get("q")) || 1));
    const months = taxYearMonths("IN", fy).slice((qtr - 1) * 3, qtr * 3);
    const rows = await db
      .select({ p: s.payslips, e: s.employees, month: s.payrollRuns.month })
      .from(s.payslips)
      .innerJoin(s.payrollRuns, eq(s.payslips.runId, s.payrollRuns.id))
      .innerJoin(s.employees, eq(s.payslips.employeeId, s.employees.id))
      .where(and(eq(s.payrollRuns.country, "IN"), eq(s.payrollRuns.status, "finalized"), inArray(s.payrollRuns.month, months)));
    if (blocked(rows.map((r) => r.e.id))) return denied();
    const out = rows.map(({ p, e, month: mm }) => {
      const ids = safeJson<Record<string, string>>(e.statutoryIds, {});
      const tds = (JSON.parse(p.deductions) as PayLine[]).find((l) => l.code === "tds")?.amount ?? 0;
      return {
        employee_code: e.code,
        pan: ids.pan ?? "PANNOTAVBL",
        name: e.name,
        section: "192A",
        month: mm,
        date_of_payment: `${mm}-28`,
        amount_paid: p.gross.toFixed(2),
        tds: tds.toFixed(2),
        surcharge: "0.00",
        cess: (tds - tds / 1.04).toFixed(2),
        total_tax_deposited: tds.toFixed(2),
      };
    });
    await audit(user.id, "export.form_24q", "payroll", `${fy}-Q${qtr}`);
    return fileResponse(toCsv(out), `form-24q-FY${fy}-${String(fy + 1).slice(2)}-Q${qtr}.csv`);
  }
  const runId = q.get("run") ?? "";
  const run = await db.query.payrollRuns.findFirst({ where: eq(s.payrollRuns.id, runId) });
  if (!run) return new Response("Payroll run not found", { status: 404 });
  const slips = await db
    .select({ p: s.payslips, e: s.employees })
    .from(s.payslips)
    .innerJoin(s.employees, eq(s.payslips.employeeId, s.employees.id))
    .where(eq(s.payslips.runId, run.id));
  if (blocked(slips.map((r) => r.e.id))) return denied();
  await audit(user.id, `export.payroll_${kind}`, "payroll_run", run.id);
  const line = (lines: PayLine[], code: string) => lines.find((l) => l.code === code)?.amount ?? 0;

  if (kind === "register") {
    const codes = (k: "earnings" | "deductions" | "employer") => [...new Set(slips.flatMap(({ p }) => (JSON.parse(p[k]) as PayLine[]).map((l) => l.label)))];
    const [ec, dc, rc] = [codes("earnings"), codes("deductions"), codes("employer")];
    const rows = slips.map(({ p, e }) => {
      const pick = (k: "earnings" | "deductions" | "employer", labels: string[]) =>
        Object.fromEntries(labels.map((l) => [l, (JSON.parse(p[k]) as PayLine[]).find((x) => x.label === l)?.amount ?? 0]));
      return {
        code: e.code,
        name: e.name,
        currency: p.currency,
        days_payable: p.daysPayable,
        ...pick("earnings", ec),
        gross: p.gross,
        ...pick("deductions", dc),
        total_deductions: p.totalDeductions,
        reimbursements: p.reimbursements,
        net: p.net,
        ...pick("employer", rc),
        employer_cost: p.employerCost,
      };
    });
    return fileResponse(toCsv(rows), `payroll-register-${run.country}-${run.month}.csv`);
  }

  if (kind === "bank") {
    // One line per person: who to pay, where, how much. Most banks accept this layout for bulk upload, or map the columns in their portal.
    const rows = slips.map(({ p, e }) => ({
      beneficiary_name: e.name,
      account_number: e.bankAccount ?? "",
      bank_code: e.bankCode ?? "",
      bank_name: e.bankName ?? "",
      amount: p.net.toFixed(2),
      currency: p.currency,
      reference: `Salary ${run.month} ${e.code}`,
      email: e.email,
    }));
    const missing = rows.filter((r) => !r.account_number).length;
    return fileResponse(toCsv(rows), `bank-transfer-${run.country}-${run.month}${missing ? `-${missing}-missing-accounts` : ""}.csv`);
  }

  if (kind === "ecr" && run.country === "IN") {
    // EPFO ECR 2.0 text upload: UAN#~#NAME#~#GROSS#~#EPF#~#EPS#~#EDLI WAGES#~#EPF CONTRI#~#EPS CONTRI#~#DIFF#~#NCP DAYS#~#REFUND
    const out = slips
      .filter(({ p }) => line(JSON.parse(p.deductions), "pf") > 0)
      .map(({ p, e }) => {
        const earn = JSON.parse(p.earnings) as PayLine[];
        const basic = line(earn, "basic");
        const epfWages = Math.round(Math.min(basic, 15_000));
        const epf = Math.round(line(JSON.parse(p.deductions), "pf"));
        const eps = Math.round(epfWages * 0.0833);
        const diff = Math.max(0, epf - eps);
        const ncp = Math.max(0, Math.round(p.daysInPeriod - p.daysPayable));
        const uan = safeJson<Record<string, string>>(e.statutoryIds, {}).uan ?? "";
        return [uan, e.name.toUpperCase(), Math.round(p.gross), epfWages, epfWages, epfWages, epf, eps, diff, ncp, 0].join("#~#");
      })
      .join("\n");
    return fileResponse(out + "\n", `ECR-${run.month}.txt`, "text/plain; charset=utf-8");
  }

  return new Response("Unknown export", { status: 404 });
}
