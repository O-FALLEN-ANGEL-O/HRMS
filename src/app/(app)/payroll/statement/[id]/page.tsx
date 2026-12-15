import Link from "@/components/link";
import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireUser, canRunPayroll } from "@/lib/auth";
import { payAccess } from "@/lib/pay-access";
import { Logo } from "@/components/logo";
import { safeJson } from "@/lib/utils";
import type { PayLine } from "@/db/schema";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { rulesFor } from "@/app/actions/payroll";
import { formBoxes, summarize, taxYearLabel, taxYearMonths, taxYearOf } from "@/lib/payroll/statement";
import { PrintButton } from "../../client";

export const metadata = { title: "Tax statement" };

export default async function StatementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ year?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  if (id !== user.id && !(canRunPayroll(user) && (await payAccess(user)).canSee(id))) notFound();
  const db = await getDb();
  const [fmt, t, org] = await Promise.all([getFmt(), getT(), getOrg()]);
  const emp = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!emp) notFound();
  const office = emp.officeId ? org.officeById.get(emp.officeId) : undefined;
  const country = office?.country ?? org.country;
  const current = taxYearOf(country, fmt.today().slice(0, 7));
  const year = /^\d{4}$/.test(sp.year ?? "") ? Number(sp.year) : current;
  const months = taxYearMonths(country, year);
  const rows = await db
    .select({ p: schema.payslips, month: schema.payrollRuns.month })
    .from(schema.payslips)
    .innerJoin(schema.payrollRuns, eq(schema.payslips.runId, schema.payrollRuns.id))
    .where(and(eq(schema.payslips.employeeId, id), eq(schema.payrollRuns.status, "finalized"), inArray(schema.payrollRuns.month, months)));
  const rules = await rulesFor(country, office?.currency ?? org.currency);
  const taxCodes = new Set(rules.deductions.filter((d) => d.type === "income_tax").map((d) => d.code));
  const s = summarize(
    rows.map(({ p, month }) => ({
      month,
      currency: p.currency,
      gross: p.gross,
      net: p.net,
      earnings: safeJson<PayLine[]>(p.earnings, []),
      deductions: safeJson<PayLine[]>(p.deductions, []),
    })),
    months,
    taxCodes,
  );
  const f = formBoxes(country, s);
  const money = (n: number) => fmt.moneyExact(n, s.currency || office?.currency || org.currency);
  const ids = safeJson<Record<string, string>>(emp.statutoryIds, {});

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href={`/people/${emp.id}`} className="text-ink-3 hover:text-ink text-sm">
          {t("Back to {name}", { name: emp.name })}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label={t("Tax year")} className="flex gap-1 text-sm">
            {[current - 2, current - 1, current].map((y) => (
              <Link
                key={y}
                href={`?year=${y}`}
                aria-current={y === year ? "page" : undefined}
                className={`rounded px-2 py-1 ${y === year ? "bg-surface-2 font-medium" : "text-ink-3 hover:text-ink"}`}
              >
                {taxYearLabel(country, y).split(" (")[0]}
              </Link>
            ))}
          </nav>
          <PrintButton />
        </div>
      </div>
      <article className="panel p-5 sm:p-8 print:border-0 print:p-0">
        <header className="border-line flex items-start justify-between gap-4 border-b pb-5">
          <div>
            <Logo href="/home" />
            <p className="text-ink-2 mt-2 text-sm">{org.name}</p>
          </div>
          <div className="text-end">
            <h1 className="font-display text-xl font-semibold">{t(f.form)}</h1>
            <p className="text-ink-2">{taxYearLabel(country, year)}</p>
          </div>
        </header>
        <dl className="border-line grid grid-cols-2 gap-x-8 gap-y-1.5 border-b py-5 text-sm sm:grid-cols-3">
          {[
            [t("Name"), emp.name],
            [t("Employee ID"), emp.code],
            [t("Designation"), emp.title],
            ...Object.entries(ids)
              .filter(([, v]) => v)
              .map(([k, v]) => [k.toUpperCase(), v]),
            [t("Months paid"), String(s.months)],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-ink-3">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        {s.months ? (
          <>
            <table className="my-5 w-full text-sm">
              <tbody className="divide-line divide-y">
                {f.boxes.map(([k, v]) => (
                  <tr key={k}>
                    <td className="py-2">{t(k)}</td>
                    <td className="tabular py-2 text-end font-medium">{typeof v === "number" ? money(v) : v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="grid gap-8 sm:grid-cols-2">
              <table className="w-full text-sm">
                <caption className="font-display pb-2 text-start font-semibold">{t("Earnings in the year")}</caption>
                <tbody className="divide-line divide-y">
                  {s.earnings.map((l) => (
                    <tr key={l.label}>
                      <td className="py-1.5">{t(l.label)}</td>
                      <td className="tabular py-1.5 text-end">{money(l.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <table className="w-full text-sm">
                <caption className="font-display pb-2 text-start font-semibold">{t("Deductions in the year")}</caption>
                <tbody className="divide-line divide-y">
                  {s.deductions.map((l) => (
                    <tr key={l.code}>
                      <td className="py-1.5">{t(l.label)}</td>
                      <td className="tabular py-1.5 text-end">{money(l.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <table className="mt-6 w-full text-sm">
              <caption className="font-display pb-2 text-start font-semibold">{t("By quarter")}</caption>
              <thead className="text-ink-3">
                <tr>
                  <th className="py-1 text-start font-normal">{t("Quarter")}</th>
                  <th className="py-1 text-end font-normal">{t("Gross")}</th>
                  <th className="py-1 text-end font-normal">{t("Tax withheld")}</th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {s.quarters.map((q, i) => (
                  <tr key={i}>
                    <td className="py-1.5">Q{i + 1}</td>
                    <td className="tabular py-1.5 text-end">{money(q.gross)}</td>
                    <td className="tabular py-1.5 text-end">{money(q.tax)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p className="text-ink-2 py-8 text-center text-sm">{t("No finalized payslips in this tax year yet.")}</p>
        )}
        <p className="text-ink-3 border-line mt-6 border-t pt-4 text-xs">{t(f.note)}</p>
      </article>
    </div>
  );
}
