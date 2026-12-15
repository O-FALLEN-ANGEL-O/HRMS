import { ExportButton } from "@/components/export-button";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { AlertCircle, AlertTriangle, Info, ClipboardCheck } from "lucide-react";
import { getDb, schema } from "@/db/client";
import type { PayLine } from "@/db/schema";
import { requireRole, canRunPayroll } from "@/lib/auth";
import { payAccess } from "@/lib/pay-access";
import { Avatar, Pill, StatusPill } from "@/components/ui";
import { getFmt } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { country as countryInfo } from "@/lib/countries";
import { safeJson } from "@/lib/utils";
import { taxYearMonths, taxYearOf } from "@/lib/payroll/statement";
import { RunActions } from "../client";
import type { PayrollFinding } from "@/lib/ai";

export default async function RunPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const user = await requireRole(canRunPayroll);
  const access = await payAccess(user);
  const db = await getDb();
  const [fmt, t] = await Promise.all([getFmt(), getT()]);
  const run = await db.query.payrollRuns.findFirst({ where: eq(schema.payrollRuns.id, runId) });
  if (!run) notFound();
  const rows = await db
    .select({ p: schema.payslips, id: schema.employees.id, name: schema.employees.name, hue: schema.employees.hue, code: schema.employees.code })
    .from(schema.payslips)
    .innerJoin(schema.employees, eq(schema.payslips.employeeId, schema.employees.id))
    .where(eq(schema.payslips.runId, runId))
    .orderBy(schema.employees.name);
  const slips = rows.map((r) => ({ ...r, deductions: safeJson<PayLine[]>(r.p.deductions, []) }));
  // One column per kind of deduction that appears in this run.
  const cols = new Map<string, string>();
  for (const s of slips) for (const d of s.deductions) cols.set(d.code, d.label);
  const review = run.aiReview ? (JSON.parse(run.aiReview) as { summary: string; source: "ai" | "rules"; findings: PayrollFinding[] }) : null;
  const sum = (k: "gross" | "net" | "reimbursements" | "totalDeductions" | "employerCost") => slips.reduce((a, s) => a + s.p[k], 0);
  const errors = review?.findings.filter((f) => f.severity === "error") ?? [];
  const flagged = new Map((review?.findings ?? []).filter((f) => f.severity !== "info").map((f) => [f.employee, f]));
  const money = (n: number) => fmt.money(n, run.currency);
  const c = countryInfo(run.country);

  return (
    <div className="space-y-6">
      <nav className="no-print text-ink-3 text-sm">
        <Link href="/payroll" className="hover:text-ink">
          {t("Payroll")}
        </Link>{" "}
        / {fmt.month(run.month)} / {c.flag} {t(c.name)}
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl">
              {c.flag} {t("Payroll, {month}", { month: fmt.month(run.month) })}
            </h1>
            <StatusPill status={run.status} />
          </div>
          <p className="text-ink-2 mt-1">
            {t("{country} · {n} people, {amount} to pay out", { country: t(c.name), n: slips.length, amount: money(sum("net")) })}
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <ExportButton href={`/api/csv/register?run=${run.id}`} label={t("Payroll register")} />
          <ExportButton href={`/api/csv/bank?run=${run.id}`} label={t("Bank transfer file")} />
          {run.country === "IN" ? <ExportButton href={`/api/csv/ecr?run=${run.id}`} label={t("PF ECR file")} /> : null}
          {run.country === "IN" && run.status === "finalized" ? (
            <ExportButton
              href={`/api/csv/24q?fy=${taxYearOf("IN", run.month)}&q=${Math.floor(taxYearMonths("IN", taxYearOf("IN", run.month)).indexOf(run.month) / 3) + 1}`}
              label={t("Form 24Q quarter")}
            />
          ) : null}
        </div>
        <RunActions runId={run.id} month={run.month} country={run.country} status={run.status} hasErrors={errors.length > 0} />
      </div>

      <section aria-label={t("Totals")} className="panel bg-line grid grid-cols-2 gap-px overflow-hidden sm:grid-cols-3 lg:grid-cols-5">
        {(
          [
            ["Gross", sum("gross")],
            ["Reimbursements", sum("reimbursements")],
            ["Deductions", sum("totalDeductions")],
            ["Net pay", sum("net")],
            ["Employer cost", sum("employerCost")],
          ] as const
        ).map(([l, v]) => (
          <div key={l} className="bg-surface px-4 py-3.5">
            <p className="text-ink-2 text-sm">{t(l)}</p>
            <p className="font-display tabular text-xl font-semibold">{money(v)}</p>
          </div>
        ))}
      </section>

      {review ? (
        <section className="panel p-5" aria-labelledby="audit">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="text-marigold size-4" aria-hidden />
            <h2 id="audit" className="font-display font-semibold">
              {t("Payroll check")}
            </h2>
            <Pill t={review.source === "ai" ? "info" : "neutral"}>{review.source === "ai" ? "Workers AI" : t("Rule checks")}</Pill>
          </div>
          <p className="mt-2 max-w-[75ch]">{review.summary}</p>
          {review.findings.length ? (
            <ul className="mt-3 space-y-1.5 text-sm">
              {review.findings
                .sort((a, b) => ["error", "warning", "info"].indexOf(a.severity) - ["error", "warning", "info"].indexOf(b.severity))
                .slice(0, 12)
                .map((f, i) => (
                  <li key={i} className="flex items-start gap-2">
                    {f.severity === "error" ? (
                      <AlertCircle className="text-rose mt-0.5 size-4 shrink-0" aria-label={t("Error")} />
                    ) : f.severity === "warning" ? (
                      <AlertTriangle className="text-marigold mt-0.5 size-4 shrink-0" aria-label={t("Warning")} />
                    ) : (
                      <Info className="text-ink-3 mt-0.5 size-4 shrink-0" aria-label={t("Note")} />
                    )}
                    <span>
                      <span className="font-medium">{f.employee}</span>: {f.message}
                    </span>
                  </li>
                ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <section className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-ink-3">
              <tr>
                <th className="px-5 py-2.5 text-start font-medium">{t("Employee")}</th>
                <th className="px-3 py-2.5 text-end font-medium">{t("Days")}</th>
                <th className="px-3 py-2.5 text-end font-medium">{t("Gross")}</th>
                {[...cols.entries()].map(([code, label]) => (
                  <th key={code} className="px-3 py-2.5 text-end font-medium whitespace-nowrap">
                    {t(label)}
                  </th>
                ))}
                <th className="px-5 py-2.5 text-end font-medium">{t("Net")}</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {slips.map((s) => {
                const f = flagged.get(s.name);
                // Confidential pay: the row stays (totals include it) but the figures don't show.
                if (!access.canSee(s.id))
                  return (
                    <tr key={s.p.id}>
                      <td className="px-5 py-2.5">
                        <span className="flex items-center gap-2.5">
                          <Avatar name={s.name} hue={s.hue} size={26} />
                          <span>
                            {s.name} <span className="text-ink-3 text-xs">{s.code}</span>
                          </span>
                        </span>
                      </td>
                      <td colSpan={cols.size + 3} className="text-ink-3 px-5 py-2.5 text-end text-xs">
                        {t("Confidential pay: only admins can see this row")}
                      </td>
                    </tr>
                  );
                return (
                  <tr key={s.p.id} className={f?.severity === "error" ? "bg-rose-soft/50" : f ? "bg-marigold-soft/40" : ""}>
                    <td className="px-5 py-2.5">
                      <Link href={`/payroll/payslip/${s.p.id}`} className="flex items-center gap-2.5 hover:underline">
                        <Avatar name={s.name} hue={s.hue} size={26} />
                        <span>
                          {s.name} <span className="text-ink-3 text-xs">{s.code}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="tabular px-3 py-2.5 text-end">{s.p.daysPayable}</td>
                    <td className="tabular px-3 py-2.5 text-end">{money(s.p.gross)}</td>
                    {[...cols.keys()].map((code) => {
                      const v = s.deductions.find((d) => d.code === code)?.amount ?? 0;
                      return (
                        <td key={code} className="text-ink-2 tabular px-3 py-2.5 text-end">
                          {v ? money(v) : "—"}
                        </td>
                      );
                    })}
                    <td className="tabular px-5 py-2.5 text-end font-medium">{money(s.p.net)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
