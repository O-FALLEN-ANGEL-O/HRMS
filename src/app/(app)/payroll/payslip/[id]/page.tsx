import Link from "@/components/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireUser, canRunPayroll } from "@/lib/auth";
import { payAccess } from "@/lib/pay-access";
import { Logo } from "@/components/logo";
import { safeJson } from "@/lib/utils";
import type { PayLine } from "@/db/schema";
import { getFmt, getOrg } from "@/lib/org";
import { getLang, getT } from "@/lib/i18n/server";
import { country as countryInfo } from "@/lib/countries";
import { PrintButton } from "../../client";

export const metadata = { title: "Payslip" };

function words(n: number): string {
  const a = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x: number) => (x < 20 ? a[x]! : `${b[Math.floor(x / 10)]}${x % 10 ? ` ${a[x % 10]}` : ""}`);
  const three = (x: number) => (x >= 100 ? `${a[Math.floor(x / 100)]} Hundred${x % 100 ? ` ${two(x % 100)}` : ""}` : two(x));
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 1_00_00_000);
  const lakh = Math.floor((n % 1_00_00_000) / 1_00_000);
  const thousand = Math.floor((n % 1_00_000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${three(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (rest) parts.push(three(rest));
  return parts.join(" ");
}

export default async function PayslipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const db = await getDb();
  const [fmt, t, lang, org] = await Promise.all([getFmt(), getT(), getLang(), getOrg()]);
  const rows = await db
    .select({ p: schema.payslips, run: schema.payrollRuns, e: schema.employees, dept: schema.departments.name, office: schema.offices })
    .from(schema.payslips)
    .innerJoin(schema.payrollRuns, eq(schema.payslips.runId, schema.payrollRuns.id))
    .innerJoin(schema.employees, eq(schema.payslips.employeeId, schema.employees.id))
    .leftJoin(schema.departments, eq(schema.employees.departmentId, schema.departments.id))
    .leftJoin(schema.offices, eq(schema.employees.officeId, schema.offices.id))
    .where(eq(schema.payslips.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) notFound();
  if (row.e.id !== user.id && !(canRunPayroll(user) && (await payAccess(user)).canSee(row.e.id))) notFound();
  if (row.run.status !== "finalized" && !canRunPayroll(user)) notFound();
  const { p, run, e, office } = row;
  const earnings = safeJson<PayLine[]>(p.earnings, []);
  const deductions = safeJson<PayLine[]>(p.deductions, []);
  const employer = safeJson<PayLine[]>(p.employer, []);
  const money = (n: number) => fmt.moneyExact(n, p.currency);
  const c = countryInfo(office?.country ?? org.country);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="no-print flex items-center justify-between">
        <Link href="/payroll" className="text-ink-3 hover:text-ink text-sm">
          {t("Back to payroll")}
        </Link>
        <PrintButton />
      </div>
      <article className="panel p-5 sm:p-8 print:border-0 print:p-0">
        <header className="border-line flex items-start justify-between border-b pb-5">
          <div>
            <Logo href="/home" />
            <p className="text-ink-2 mt-2 text-sm">
              {org.name}
              {office ? `, ${office.city}, ${t(c.name)}` : ""}
            </p>
          </div>
          <div className="text-end">
            <p className="font-display text-xl font-semibold">{t("Payslip")}</p>
            <p className="text-ink-2">{fmt.month(run.month)}</p>
            {run.status !== "finalized" ? <p className="text-marigold-ink mt-1 text-sm font-medium">{t("Draft, not yet published")}</p> : null}
          </div>
        </header>
        <dl className="border-line grid grid-cols-2 gap-x-8 gap-y-1.5 border-b py-5 text-sm sm:grid-cols-3">
          {[
            [t("Name"), e.name],
            [t("Employee ID"), e.code],
            [t("Designation"), e.title],
            [t("Team"), row.dept ?? "—"],
            [t("Office"), office?.name ?? e.location],
            [t("Days paid"), `${p.daysPayable} / ${p.daysInPeriod}`],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-ink-3">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-8 py-5 sm:grid-cols-2">
          <table className="w-full text-sm">
            <caption className="font-display pb-2 text-start font-semibold">{t("Earnings")}</caption>
            <tbody className="divide-line divide-y">
              {[...earnings.map((l) => [t(l.label), l.amount] as const), ...(p.reimbursements ? [[t("Reimbursements"), p.reimbursements] as const] : [])].map(
                ([k, v]) => (
                  <tr key={k}>
                    <td className="py-1.5">{k}</td>
                    <td className="tabular py-1.5 text-end">{money(v)}</td>
                  </tr>
                ),
              )}
              <tr className="font-semibold">
                <td className="py-2">{t("Total earnings")}</td>
                <td className="tabular py-2 text-end">{money(p.gross)}</td>
              </tr>
            </tbody>
          </table>
          <table className="w-full text-sm">
            <caption className="font-display pb-2 text-start font-semibold">{t("Deductions")}</caption>
            <tbody className="divide-line divide-y">
              {deductions.length ? (
                deductions.map((l) => (
                  <tr key={l.code}>
                    <td className="py-1.5">{t(l.label)}</td>
                    <td className="tabular py-1.5 text-end">{money(l.amount)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="text-ink-3 py-1.5" colSpan={2}>
                    {t("No deductions")}
                  </td>
                </tr>
              )}
              <tr className="font-semibold">
                <td className="py-2">{t("Total deductions")}</td>
                <td className="tabular py-2 text-end">{money(p.totalDeductions)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <footer className="bg-surface-2 rounded-[10px] px-5 py-4 print:bg-transparent print:px-0">
          <div className="flex items-baseline justify-between gap-4">
            <p className="font-display text-lg font-semibold">{t("Net pay")}</p>
            <p className="font-display tabular text-3xl font-semibold">{money(p.net)}</p>
          </div>
          {p.currency === "INR" && lang === "en" ? <p className="text-ink-2 mt-1 text-sm">Rupees {words(Math.round(p.net))} only</p> : null}
        </footer>
        {employer.length ? (
          <div className="mt-5 text-sm">
            <p className="font-display font-semibold">{t("Paid by the company on top of your salary")}</p>
            <ul className="text-ink-2 mt-1.5 grid gap-x-8 gap-y-1 sm:grid-cols-2">
              {employer.map((l) => (
                <li key={l.code} className="flex justify-between">
                  <span>{t(l.label)}</span>
                  <span className="tabular">{money(l.amount)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="text-ink-3 mt-5 text-xs">{t("Computer-generated payslip. No signature required.")}</p>
      </article>
    </div>
  );
}
