import { ExportButton } from "@/components/export-button";
import { Suspense } from "react";
import { and, desc, eq } from "drizzle-orm";
import { Receipt } from "lucide-react";
import { getDb, schema } from "@/db/client";
import { requireUser, isPeopleTeam } from "@/lib/auth";
import { Avatar, EmptyState, PageHeader, Panel, Stat, StatusPill } from "@/components/ui";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { toBase } from "@/lib/format";
import { NewExpense } from "./client";

export const metadata = { title: "Expenses" };

const CAT: Record<string, string> = { travel: "Travel", meals: "Meals", internet: "Internet", equipment: "Equipment", learning: "Learning", other: "Other" };

export default async function ExpensesPage() {
  const user = await requireUser();
  const db = await getDb();
  const [fmt, t, org] = await Promise.all([getFmt(), getT(), getOrg()]);
  const today = fmt.today();
  const year = today.slice(0, 4);
  const cur = fmt.cfg.currency;
  const mine = await db.select().from(schema.expenses).where(eq(schema.expenses.employeeId, user.id)).orderBy(desc(schema.expenses.spentOn));
  const thisYear = mine.filter((e) => e.spentOn.startsWith(year));
  // Totals in the viewer's own currency (claims in other currencies are converted through the company's rates).
  const inMine = (amount: number, c: string) =>
    c === cur ? amount : toBase(amount, c, org.currency, org.fx) / (cur === org.currency ? 1 : (org.fx[cur] ?? 1));
  const sum = (s: string[]) => thisYear.filter((e) => s.includes(e.status)).reduce((a, e) => a + inMine(e.amount, e.currency), 0);

  const queue = isPeopleTeam(user)
    ? await db
        .select({ e: schema.expenses, name: schema.employees.name, hue: schema.employees.hue })
        .from(schema.expenses)
        .innerJoin(schema.employees, eq(schema.expenses.employeeId, schema.employees.id))
        .where(and(eq(schema.expenses.status, "approved")))
        .orderBy(desc(schema.expenses.decidedAt))
    : [];
  const queueByCurrency = new Map<string, number>();
  for (const q of queue) queueByCurrency.set(q.e.currency, (queueByCurrency.get(q.e.currency) ?? 0) + q.e.amount);

  return (
    <>
      <PageHeader
        title={t("Expenses")}
        description={t("File claims within 30 days. Approved claims are paid with the next payroll run.")}
        actions={
          <Suspense>
            {isPeopleTeam(user) || user.reportCount > 0 ? <ExportButton href={`/api/csv/expenses?month=${today.slice(0, 7)}`} label={t("Export CSV")} /> : null}
            <NewExpense today={today} currency={cur} currencies={org.currencies} />
          </Suspense>
        }
      />
      <section className="panel bg-line mb-6 grid grid-cols-1 gap-px overflow-hidden sm:grid-cols-3" aria-label={t("Summary")}>
        {[
          { label: t("Waiting for approval"), value: fmt.money(sum(["pending"])) },
          { label: t("Approved, paid next payroll"), value: fmt.money(sum(["approved"])) },
          { label: t("Reimbursed in {year}", { year }), value: fmt.money(sum(["reimbursed"])) },
        ].map((s) => (
          <div key={s.label} className="bg-surface px-4 py-4">
            <Stat {...s} />
          </div>
        ))}
      </section>

      <div className={isPeopleTeam(user) ? "grid gap-6 xl:grid-cols-[1.4fr_1fr]" : ""}>
        <Panel title={t("Your claims")} bodyClassName="p-0">
          {mine.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-ink-3 text-start">
                  <tr className="border-line border-b">
                    <th className="px-5 py-2.5 text-start font-medium">{t("Date")}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t("What for")}</th>
                    <th className="px-3 py-2.5 text-start font-medium">{t("Category")}</th>
                    <th className="px-3 py-2.5 text-end font-medium">{t("Amount")}</th>
                    <th className="px-5 py-2.5 text-end font-medium">{t("Status")}</th>
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {mine.map((e) => (
                    <tr key={e.id}>
                      <td className="text-ink-2 tabular px-5 py-3 whitespace-nowrap">{fmt.date(e.spentOn)}</td>
                      <td className="max-w-[28ch] px-3 py-3">{e.description}</td>
                      <td className="text-ink-2 px-3 py-3">{t(CAT[e.category]!)}</td>
                      <td className="tabular px-3 py-3 text-end font-medium">{fmt.moneyExact(e.amount, e.currency)}</td>
                      <td className="px-5 py-3 text-end">
                        <StatusPill status={e.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={<Receipt />} title={t("No claims yet")}>
              {t("Travel, meals with customers, home internet and learning can be claimed here.")}
            </EmptyState>
          )}
        </Panel>
        {isPeopleTeam(user) ? (
          <Panel title={t("Approved, going into payroll")} bodyClassName="p-0">
            {queue.length ? (
              <ul className="divide-line divide-y">
                {queue.map((q) => (
                  <li key={q.e.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <Avatar name={q.name} hue={q.hue} size={28} />
                    <span className="min-w-0 flex-1 break-words sm:truncate">
                      <span className="font-medium">{q.name}</span> <span className="text-ink-2">{q.e.description}</span>
                    </span>
                    <span className="tabular font-medium">{fmt.moneyExact(q.e.amount, q.e.currency)}</span>
                  </li>
                ))}
                {[...queueByCurrency.entries()].map(([c, total]) => (
                  <li key={c} className="flex justify-between px-5 py-3 text-sm font-semibold">
                    <span>
                      {t("Total")} {queueByCurrency.size > 1 ? c : ""}
                    </span>
                    <span className="tabular">{fmt.moneyExact(total, c)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-2 px-5 py-6 text-sm">{t("No approved claims waiting. They'll be added to payslips when you run payroll.")}</p>
            )}
          </Panel>
        ) : null}
      </div>
    </>
  );
}
