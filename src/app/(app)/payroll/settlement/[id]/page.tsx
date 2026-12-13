import Link from "@/components/link";
import { notFound } from "next/navigation";
import { finalSettlement } from "@/app/actions/payroll";
import { Logo } from "@/components/logo";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { PrintButton, SettleButton } from "../../client";

export const metadata = { title: "Final settlement" };

export default async function SettlementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await finalSettlement(id);
  if (!s) notFound();
  const [fmt, t, org] = await Promise.all([getFmt(), getT(), getOrg()]);
  const money = (n: number, c = s.currency) => fmt.moneyExact(n, c);
  const encashTotal = s.encash.reduce((a, e) => a + e.amount, 0);
  const loanTotal = s.loans.filter((l) => l.currency === s.currency).reduce((a, l) => a + l.left, 0);
  const net = encashTotal + s.gratuity.amount - loanTotal;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href={`/people/${s.emp.id}`} className="text-ink-3 hover:text-ink text-sm">
          {t("Back to {name}", { name: s.emp.name })}
        </Link>
        <div className="flex gap-2">
          <PrintButton />
          <SettleButton employeeId={s.emp.id} done={s.alreadyAdded} />
        </div>
      </div>
      {!s.emp.hasExitDate ? (
        <p className="no-print bg-marigold-soft text-marigold-ink rounded-lg px-4 py-2 text-sm">
          {t("No last working day is set, so this uses today. Start offboarding to set one.")}
        </p>
      ) : null}
      <article className="panel p-5 sm:p-8 print:border-0 print:p-0">
        <header className="border-line flex items-start justify-between gap-4 border-b pb-5">
          <div>
            <Logo href="/home" />
            <p className="text-ink-2 mt-2 text-sm">{org.name}</p>
          </div>
          <div className="text-end">
            <h1 className="font-display text-xl font-semibold">{t("Full and final settlement")}</h1>
            <p className="text-ink-2">{fmt.date(s.emp.exitOn)}</p>
          </div>
        </header>
        <dl className="border-line grid grid-cols-2 gap-x-8 gap-y-1.5 border-b py-5 text-sm sm:grid-cols-3">
          {[
            [t("Name"), s.emp.name],
            [t("Employee ID"), s.emp.code],
            [t("Designation"), s.emp.title],
            [t("Joined"), fmt.date(s.emp.joinedOn)],
            [t("Last working day"), fmt.date(s.emp.exitOn)],
            [t("Service"), t("{n} years", { n: Math.round(s.years * 10) / 10 })],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-ink-3">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <table className="my-5 w-full text-sm">
          <tbody className="divide-line divide-y">
            <tr>
              <td className="py-2">
                {t("Salary for {month}", { month: fmt.month(s.finalMonth) })}
                <span className="text-ink-3 block text-xs">{t("Paid pro rata to the last day in that month's payroll")}</span>
              </td>
              <td className="tabular py-2 text-end">{t("In payroll")}</td>
            </tr>
            {s.encash.map((e) => (
              <tr key={e.type}>
                <td className="py-2">
                  {t("Leave encashment: {type}", { type: t(e.type) })}
                  <span className="text-ink-3 block text-xs">{t("{days} days × {daily} a day", { days: e.days, daily: money(s.daily) })}</span>
                </td>
                <td className="tabular py-2 text-end">{money(e.amount)}</td>
              </tr>
            ))}
            <tr>
              <td className="py-2">
                {t("Gratuity")}
                <span className="text-ink-3 block text-xs">{t(s.gratuity.basis)}</span>
              </td>
              <td className="tabular py-2 text-end">{money(s.gratuity.amount)}</td>
            </tr>
            {s.loans.map((l) => (
              <tr key={l.id}>
                <td className="py-2">{l.kind === "advance" ? t("Salary advance balance") : t("Loan balance")}</td>
                <td className="tabular text-bad py-2 text-end">−{money(l.left, l.currency)}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="py-2">{t("Settlement on top of final salary")}</td>
              <td className="tabular py-2 text-end">{money(net)}</td>
            </tr>
          </tbody>
        </table>
        {s.expenses.length ? (
          <div className="text-sm">
            <h2 className="font-display mb-2 font-semibold">{t("Open expense claims")}</h2>
            <ul className="divide-line divide-y">
              {s.expenses.map((x) => (
                <li key={x.id} className="flex justify-between py-1.5">
                  <span>
                    {x.title} <span className="text-ink-3 text-xs">· {t(x.status)}</span>
                  </span>
                  <span className="tabular">{money(x.amount, x.currency)}</span>
                </li>
              ))}
            </ul>
            <p className="text-ink-3 mt-1 text-xs">{t("Approved claims are paid with the final salary. Decide pending ones before the last payroll.")}</p>
          </div>
        ) : null}
        <p className="text-ink-3 border-line mt-6 border-t pt-4 text-xs">
          {t("Encashment uses monthly pay ÷ 30 a day. Check figures against the employment contract and local law before paying.")}
        </p>
      </article>
    </div>
  );
}
