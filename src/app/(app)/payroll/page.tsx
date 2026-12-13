import Link from "@/components/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { Wallet, FileText, Settings2 } from "lucide-react";
import { getDb, schema } from "@/db/client";
import { requireUser, canRunPayroll } from "@/lib/auth";
import { computePayslip } from "@/lib/payroll/engine";
import { rulesFor } from "@/app/actions/payroll";
import { Button, EmptyState, PageHeader, Panel, Stat, StatusPill } from "@/components/ui";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { country as countryInfo } from "@/lib/countries";
import { safeJson } from "@/lib/utils";
import { toBase } from "@/lib/format";
import { RunPayroll } from "./client";

export const metadata = { title: "Payroll" };

export default async function PayrollPage() {
  const user = await requireUser();
  const db = await getDb();
  const [fmt, t, org] = await Promise.all([getFmt(), getT(), getOrg()]);
  const month = fmt.today().slice(0, 7);
  const myCountry = user.office?.country ?? org.country;

  const [mySlips, structure] = await Promise.all([
    db
      .select({ p: schema.payslips, month: schema.payrollRuns.month })
      .from(schema.payslips)
      .innerJoin(schema.payrollRuns, eq(schema.payslips.runId, schema.payrollRuns.id))
      .where(and(eq(schema.payslips.employeeId, user.id), eq(schema.payrollRuns.status, "finalized")))
      .orderBy(desc(schema.payrollRuns.month)),
    db.query.salaryStructures.findFirst({ where: eq(schema.salaryStructures.employeeId, user.id) }),
  ]);

  const runs = canRunPayroll(user)
    ? await db
        .select({
          r: schema.payrollRuns,
          headcount: sql<number>`count(${schema.payslips.id})`,
          gross: sql<number>`coalesce(sum(${schema.payslips.gross}),0)`,
          net: sql<number>`coalesce(sum(${schema.payslips.net}),0)`,
          cost: sql<number>`coalesce(sum(${schema.payslips.employerCost}),0)`,
        })
        .from(schema.payrollRuns)
        .leftJoin(schema.payslips, eq(schema.payslips.runId, schema.payrollRuns.id))
        .groupBy(schema.payrollRuns.id)
        .orderBy(desc(schema.payrollRuns.month), schema.payrollRuns.country)
    : [];
  const payCountries = [...new Set(org.offices.map((o) => o.country))];
  const thisMonth = payCountries.map((c) => ({
    country: c,
    run: runs.find((r) => r.r.month === month && r.r.country === c),
    people: 0,
  }));

  const rules = structure ? await rulesFor(myCountry, structure.currency) : null;
  const preview =
    structure && rules
      ? computePayslip(rules, {
          annualPay: structure.annualPay,
          daysInPeriod: 30,
          options: safeJson(structure.options, {}),
        })
      : null;
  const months = [...new Set(runs.map((r) => r.r.month))];
  const missingFx = org.currencies.filter((c) => c !== org.currency && !org.fx[c]);

  return (
    <>
      <PageHeader
        title={t("Payroll")}
        description={
          canRunPayroll(user)
            ? t("Run payroll for each country, review what changed, then finalize to publish payslips.")
            : t("Your payslips and salary breakup.")
        }
        actions={
          canRunPayroll(user) ? (
            <Button asChild variant="outline">
              <Link href="/settings/payroll">
                <Settings2 aria-hidden /> {t("Payroll rules")}
              </Link>
            </Button>
          ) : null
        }
      />

      {canRunPayroll(user) ? (
        <>
          <Panel title={t("{month} by country", { month: fmt.month(month) })} className="mb-6" bodyClassName="p-0">
            <ul className="divide-line divide-y">
              {thisMonth.map(({ country, run }) => {
                const c = countryInfo(country);
                return (
                  <li key={country} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <span className="text-2xl" aria-hidden>
                      {c.flag}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{t(c.name)}</p>
                      <p className="text-ink-3 text-xs">
                        {run ? t("{n} payslips · {net} net", { n: run.headcount, net: fmt.money(run.net, run.r.currency) }) : t("Not run yet")}
                      </p>
                    </div>
                    {run ? <StatusPill status={run.r.status} /> : null}
                    {run ? (
                      <Link className="link text-sm" href={`/payroll/${run.r.id}`}>
                        {run.r.status === "draft" ? t("Review") : t("Open")}
                      </Link>
                    ) : null}
                    {!run || run.r.status === "draft" ? <RunPayroll month={month} country={country} rerun={!!run} /> : null}
                  </li>
                );
              })}
            </ul>
          </Panel>

          {missingFx.length ? (
            <p className="bg-marigold-soft text-marigold-ink mb-4 rounded-[10px] px-4 py-2.5 text-sm">
              {t("Set exchange rates for {list} to see company totals in {base}.", { list: missingFx.join(", "), base: org.currency })}{" "}
              {user.role === "admin" ? (
                <Link className="link" href="/settings">
                  {t("Exchange rates")}
                </Link>
              ) : null}
            </p>
          ) : null}
          <Panel title={t("Payroll history")} className="mb-6" bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-ink-3">
                  <tr className="border-line border-b">
                    <th className="px-5 py-2.5 text-start font-medium">{t("Month")}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t("Country")}</th>
                    <th className="px-3 py-2.5 text-end font-medium">{t("People")}</th>
                    <th className="px-3 py-2.5 text-end font-medium">{t("Gross")}</th>
                    <th className="px-3 py-2.5 text-end font-medium">{t("Net pay")}</th>
                    <th className="px-3 py-2.5 text-end font-medium">{t("Cost in {currency}", { currency: org.currency })}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t("Status")}</th>
                    <th className="px-5 py-2.5" />
                  </tr>
                </thead>
                {months.map((m) => {
                  const rows = runs.filter((r) => r.r.month === m);
                  const total = rows.reduce((a, r) => a + toBase(r.cost, r.r.currency, org.currency, org.fx), 0);
                  return (
                    <tbody key={m} className="divide-line border-line divide-y border-b">
                      {rows.map((r, i) => (
                        <tr key={r.r.id}>
                          <td className="px-5 py-3 font-medium">{i === 0 ? fmt.month(r.r.month) : ""}</td>
                          <td className="px-3 py-3">
                            {countryInfo(r.r.country).flag} {r.r.country}
                          </td>
                          <td className="tabular px-3 py-3 text-end">{r.headcount}</td>
                          <td className="tabular px-3 py-3 text-end">{fmt.money(r.gross, r.r.currency)}</td>
                          <td className="tabular px-3 py-3 text-end font-medium">{fmt.money(r.net, r.r.currency)}</td>
                          <td className="tabular text-ink-2 px-3 py-3 text-end">
                            {fmt.money(toBase(r.cost, r.r.currency, org.currency, org.fx), org.currency)}
                          </td>
                          <td className="px-3 py-3">
                            <StatusPill status={r.r.status} />
                          </td>
                          <td className="px-5 py-3 text-end">
                            <Link className="link" href={`/payroll/${r.r.id}`}>
                              {r.r.status === "draft" ? t("Review") : t("Open")}
                            </Link>
                          </td>
                        </tr>
                      ))}
                      {rows.length > 1 ? (
                        <tr className="bg-surface-2/50">
                          <td className="px-5 py-2 text-xs" colSpan={5}>
                            {t("Company total for {month}", { month: fmt.month(m) })}
                          </td>
                          <td className="tabular px-3 py-2 text-end text-sm font-semibold">{fmt.money(total, org.currency)}</td>
                          <td colSpan={2} />
                        </tr>
                      ) : null}
                    </tbody>
                  );
                })}
              </table>
            </div>
          </Panel>
        </>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        {preview && structure && rules ? (
          <Panel title={t("Your monthly salary")}>
            <dl className="divide-line divide-y text-sm">
              {preview.earnings.map((l) => (
                <div key={l.code} className="flex justify-between py-2">
                  <dt className="text-ink-2">{t(l.label)}</dt>
                  <dd className="tabular">{fmt.moneyExact(l.amount, rules.currency)}</dd>
                </div>
              ))}
              <div className="flex justify-between py-2 font-medium">
                <dt>{t("Gross")}</dt>
                <dd className="tabular">{fmt.moneyExact(preview.gross, rules.currency)}</dd>
              </div>
              {preview.deductions.map((l) => (
                <div key={l.code} className="text-ink-2 flex justify-between py-2">
                  <dt>− {t(l.label)}</dt>
                  <dd className="tabular">{fmt.moneyExact(l.amount, rules.currency)}</dd>
                </div>
              ))}
              <div className="flex justify-between py-2 font-semibold">
                <dt>{t("Take-home")}</dt>
                <dd className="tabular">{fmt.moneyExact(preview.net, rules.currency)}</dd>
              </div>
              {preview.employer.map((l) => (
                <div key={l.code} className="text-ink-3 flex justify-between py-1.5 text-xs">
                  <dt>{t("{label} (paid by the company)", { label: t(l.label) })}</dt>
                  <dd className="tabular">{fmt.moneyExact(l.amount, rules.currency)}</dd>
                </div>
              ))}
            </dl>
            <p className="text-ink-3 mt-3 text-xs">
              {t("Annual pay {amount}. Estimated with {rules}.", { amount: fmt.money(structure.annualPay, structure.currency), rules: rules.name })}
            </p>
          </Panel>
        ) : null}
        <Panel
          title={t("Your payslips")}
          bodyClassName="p-0"
          action={
            <Link className="link text-sm" href={`/payroll/statement/${user.id}`}>
              {t("Year-end tax statement")}
            </Link>
          }
        >
          {mySlips.length ? (
            <>
              <div className="bg-line grid grid-cols-2 gap-px">
                <div className="bg-surface px-5 py-4">
                  <Stat label={t("Net pay, {month}", { month: fmt.month(mySlips[0]!.month) })} value={fmt.money(mySlips[0]!.p.net, mySlips[0]!.p.currency)} />
                </div>
                <div className="bg-surface px-5 py-4">
                  <Stat
                    label={t("Deductions this year")}
                    value={fmt.money(
                      mySlips.filter((s) => s.month.startsWith(month.slice(0, 4))).reduce((a, s) => a + s.p.totalDeductions, 0),
                      mySlips[0]!.p.currency,
                    )}
                  />
                </div>
              </div>
              <ul className="divide-line border-line divide-y border-t">
                {mySlips.map((s) => (
                  <li key={s.p.id}>
                    <Link href={`/payroll/payslip/${s.p.id}`} className="hover:bg-surface-2 flex items-center gap-3 px-5 py-3">
                      <FileText className="text-ink-3 size-4" aria-hidden />
                      <span className="flex-1 text-sm font-medium">{fmt.month(s.month)}</span>
                      <span className="tabular text-sm">{fmt.money(s.p.net, s.p.currency)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyState icon={<Wallet />} title={t("No payslips yet")}>
              {t("Your first payslip appears here after your first payroll is finalized.")}
            </EmptyState>
          )}
        </Panel>
      </div>
      <p className="text-ink-3 mt-4 text-xs">
        {t("Payroll rules are a starting point for each country and aren't tax advice. Check them with a local adviser.")}
      </p>
    </>
  );
}
