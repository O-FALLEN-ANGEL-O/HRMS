import Link from "@/components/link";
import { notFound } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { CalendarDays, Mail, MapPin, Phone, Briefcase, Clock, FileText } from "lucide-react";
import { getDb, schema } from "@/db/client";
import { payAccess } from "@/lib/pay-access";
import { PayReveal } from "@/components/pay-reveal";
import { compaRatio } from "@/lib/comp/engine";
import { BandBar } from "@/app/(app)/pay/client";
import { requireUser, isPeopleTeam } from "@/lib/auth";
import { leaveBalances } from "@/lib/queries";
import { computePayslip } from "@/lib/payroll/engine";
import { rulesFor } from "@/app/actions/payroll";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/core";
import { country as countryInfo } from "@/lib/countries";
import { Avatar, Panel, Pill, Progress, StatusPill } from "@/components/ui";
import { daysBetween, safeJson } from "@/lib/utils";
import { AccessLink, AddLoan, AddPayItem, EditProfile, LocalTime, Offboard, RemovePayItem, ResetTwoStep, SalaryEditor, SendDocument, SetBand } from "./client";

const fromEmp = alias(schema.employees, "from_emp");

function tenure(joined: string, today: string, t: T) {
  const days = daysBetween(joined, today);
  if (days < 0) return t.plural(-days, "Joins in {n} day", "Joins in {n} days");
  const y = Math.floor(days / 365);
  const m = Math.floor((days % 365) / 30);
  const yy = t.plural(y, "{n} year", "{n} years");
  const mm = t.plural(m, "{n} month", "{n} months");
  return y ? `${yy}${m ? `, ${mm}` : ""}` : m ? mm : t.plural(days, "{n} day", "{n} days");
}

export default async function ProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const db = await getDb();
  const emp = await db.query.employees.findFirst({ where: eq(schema.employees.id, id) });
  if (!emp) notFound();
  const [fmt, t, org] = await Promise.all([getFmt(), getT(), getOrg()]);
  const today = fmt.today();
  const self = emp.id === user.id;
  const canSeePrivate = self || isPeopleTeam(user) || emp.managerId === user.id;
  // Pay has its own, stricter rule: see src/lib/pay-access.ts.
  const pay = await payAccess(user);
  const canSeePay = pay.canSee(emp.id);
  const canEditPay = pay.canEdit(emp.id);
  const office = emp.officeId ? org.officeById.get(emp.officeId) : undefined;
  const c = countryInfo(office?.country ?? org.country);

  const [dept, manager, reports, departments, everyone, assets, kudos, goals, salary, chain, docs, templates] = await Promise.all([
    emp.departmentId ? db.query.departments.findFirst({ where: eq(schema.departments.id, emp.departmentId) }) : null,
    emp.managerId ? db.query.employees.findFirst({ where: eq(schema.employees.id, emp.managerId) }) : null,
    db
      .select()
      .from(schema.employees)
      .where(and(eq(schema.employees.managerId, emp.id), inArray(schema.employees.status, ["active", "onboarding", "offboarding"]))),
    db.select().from(schema.departments),
    isPeopleTeam(user) ? db.select({ id: schema.employees.id, name: schema.employees.name }).from(schema.employees).orderBy(schema.employees.name) : [],
    canSeePrivate ? db.select().from(schema.assets).where(eq(schema.assets.assignedTo, emp.id)) : [],
    db
      .select({ k: schema.kudos, from: fromEmp.name, fromHue: fromEmp.hue })
      .from(schema.kudos)
      .innerJoin(fromEmp, eq(schema.kudos.fromId, fromEmp.id))
      .where(eq(schema.kudos.toId, emp.id))
      .orderBy(desc(schema.kudos.createdAt))
      .limit(4),
    db
      .select({
        oid: schema.objectives.id,
        title: schema.objectives.title,
        start: schema.keyResults.start,
        target: schema.keyResults.target,
        current: schema.keyResults.current,
      })
      .from(schema.objectives)
      .innerJoin(schema.keyResults, eq(schema.keyResults.objectiveId, schema.objectives.id))
      .where(eq(schema.objectives.ownerId, emp.id)),
    canSeePay ? db.query.salaryStructures.findFirst({ where: eq(schema.salaryStructures.employeeId, emp.id) }) : null,
    (async () => {
      const out: { id: string; name: string; title: string }[] = [];
      let cur = emp.managerId;
      while (cur && out.length < 6) {
        const m = await db.query.employees.findFirst({ where: eq(schema.employees.id, cur) });
        if (!m) break;
        out.unshift({ id: m.id, name: m.name, title: m.title });
        cur = m.managerId;
      }
      return out;
    })(),
    canSeePrivate
      ? db
          .select({ d: schema.documents, sig: schema.signatureRequests.status })
          .from(schema.documents)
          .leftJoin(schema.signatureRequests, eq(schema.signatureRequests.documentId, schema.documents.id))
          .where(eq(schema.documents.employeeId, emp.id))
          .orderBy(desc(schema.documents.createdAt))
      : [],
    isPeopleTeam(user) ? db.select({ id: schema.documentTemplates.id, name: schema.documentTemplates.name }).from(schema.documentTemplates) : [],
  ]);
  const hr = canEditPay;
  const [adjustments, loans, revisions] = canSeePay
    ? await Promise.all([
        db
          .select()
          .from(schema.payrollAdjustments)
          .where(eq(schema.payrollAdjustments.employeeId, emp.id))
          .orderBy(desc(schema.payrollAdjustments.month))
          .limit(12),
        db.select().from(schema.loans).where(eq(schema.loans.employeeId, emp.id)).orderBy(desc(schema.loans.createdAt)),
        db.select().from(schema.salaryRevisions).where(eq(schema.salaryRevisions.employeeId, emp.id)).orderBy(desc(schema.salaryRevisions.createdAt)).limit(10),
      ])
    : [[], [], []];
  const balances = canSeePrivate ? await leaveBalances(emp.id, today.slice(0, 4), office?.country) : [];
  const rules = canSeePay ? await rulesFor(office?.country ?? org.country, office?.currency ?? org.currency) : null;
  const band = canSeePay && emp.bandId ? await db.query.payBands.findFirst({ where: eq(schema.payBands.id, emp.bandId) }) : undefined;
  const bandChoices = canEditPay
    ? await db
        .select()
        .from(schema.payBands)
        .where(eq(schema.payBands.country, office?.country ?? org.country))
        .orderBy(schema.payBands.level)
    : [];
  const slip = salary && rules ? computePayslip(rules, { annualPay: salary.annualPay, daysInPeriod: 30, options: safeJson(salary.options, {}) }) : null;

  const objectives = new Map<string, { title: string; p: number[] }>();
  for (const g of goals) {
    const o = objectives.get(g.oid) ?? { title: g.title, p: [] };
    o.p.push(g.target === g.start ? 1 : Math.max(0, Math.min(1, (g.current - g.start) / (g.target - g.start))));
    objectives.set(g.oid, o);
  }

  return (
    <div className="space-y-6">
      <nav aria-label={t("Reporting line")} className="text-ink-3 flex flex-wrap items-center gap-1 text-sm">
        <Link href="/people" className="hover:text-ink">
          {t("People")}
        </Link>
        {chain.map((c) => (
          <span key={c.id} className="flex items-center gap-1">
            <span aria-hidden>/</span>
            <Link href={`/people/${c.id}`} className="hover:text-ink">
              {c.name}
            </Link>
          </span>
        ))}
      </nav>

      <section className="panel overflow-hidden">
        <div
          className="h-20"
          style={{ background: `linear-gradient(100deg, oklch(0.9 0.05 ${dept?.hue ?? 220}) 0%, oklch(0.94 0.03 ${emp.hue}) 100%)` }}
          aria-hidden
        />
        <div className="flex flex-col gap-4 px-6 pb-6 sm:flex-row sm:items-end">
          <Avatar name={emp.name} hue={emp.hue} size={88} className="ring-surface -mt-11 ring-4" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl">{emp.name}</h1>
              {emp.status !== "active" ? <StatusPill status={emp.status} /> : null}
            </div>
            <p className="text-ink-2">
              {emp.title}, {dept?.name}
              {office ? ` · ${c.flag} ${office.city}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {self || isPeopleTeam(user) ? (
              <EditProfile
                emp={{
                  id: emp.id,
                  title: emp.title,
                  departmentId: emp.departmentId,
                  managerId: emp.managerId,
                  role: emp.role,
                  email: emp.email,
                  officeId: emp.officeId,
                  employmentType: emp.employmentType,
                  phone: emp.phone,
                  bio: emp.bio,
                  skills: emp.skills,
                  compAccess: emp.compAccess,
                  payConfidential: emp.payConfidential,
                }}
                hr={isPeopleTeam(user)}
                admin={user.role === "admin"}
                departments={departments.map((d) => ({ id: d.id, name: d.name }))}
                offices={org.offices.map((o) => ({ id: o.id, name: o.name }))}
                people={everyone.filter((p) => p.id !== emp.id)}
              />
            ) : null}
            {isPeopleTeam(user) && !self && emp.status !== "exited" ? <AccessLink id={emp.id} hasPassword={!!emp.passwordHash} /> : null}
            {user.role === "admin" && !self && emp.totpEnabled && emp.status !== "exited" ? <ResetTwoStep id={emp.id} name={emp.name} /> : null}
            {isPeopleTeam(user) && !self && emp.status === "active" ? <Offboard id={emp.id} name={emp.name} today={today} /> : null}
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-6">
          <Panel title={t("About")}>
            {emp.bio ? <p className="mb-4 text-sm">{emp.bio}</p> : null}
            <dl className="space-y-2.5 text-sm">
              {[
                [
                  Mail,
                  "Email",
                  <a key="e" className="link" href={`mailto:${emp.email}`}>
                    {emp.email}
                  </a>,
                ],
                [Phone, t("Phone"), emp.phone ?? "—"],
                [MapPin, t("Office"), office ? `${office.name}, ${t(c.name)}` : emp.location],
                ...(office ? [[Clock, t("Local time"), <LocalTime key="lt" timeZone={office.timezone} />] as const] : []),
                [
                  Briefcase,
                  t("Employee ID"),
                  `${emp.code}, ${t(emp.employmentType === "full_time" ? "Full-time" : emp.employmentType === "part_time" ? "Part-time" : emp.employmentType === "contract" ? "Contract" : "Intern")}`,
                ],
                [CalendarDays, t("Joined"), `${fmt.longDate(emp.joinedOn)} (${tenure(emp.joinedOn, today, t)})`],
                ...(emp.exitOn ? [[CalendarDays, t("Last day"), fmt.longDate(emp.exitOn)] as const] : []),
              ].map(([Icon, label, value]) => {
                const I = Icon as typeof Mail;
                return (
                  <div key={label as string} className="flex gap-3">
                    <I className="text-ink-3 mt-0.5 size-4 shrink-0" aria-hidden />
                    <dt className="sr-only">{label as string}</dt>
                    <dd className="min-w-0 break-words">{value as React.ReactNode}</dd>
                  </div>
                );
              })}
            </dl>
            {emp.skills ? (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {emp.skills.split(",").map((s) => (
                  <Pill key={s}>{s.trim()}</Pill>
                ))}
              </div>
            ) : null}
          </Panel>

          <Panel title={t("Team")}>
            {manager ? (
              <div className="mb-4">
                <p className="text-ink-3 mb-2 text-xs">{t("Reports to")}</p>
                <Link href={`/people/${manager.id}`} className="hover:bg-surface-2 flex items-center gap-3 rounded-lg p-1">
                  <Avatar name={manager.name} hue={manager.hue} size={34} />
                  <span className="text-sm">
                    <span className="block font-medium">{manager.name}</span>
                    <span className="text-ink-2">{manager.title}</span>
                  </span>
                </Link>
              </div>
            ) : null}
            {reports.length ? (
              <>
                <p className="text-ink-3 mb-2 text-xs">{t.plural(reports.length, "{n} direct report", "{n} direct reports")}</p>
                <ul className="space-y-1">
                  {reports.map((r) => (
                    <li key={r.id}>
                      <Link href={`/people/${r.id}`} className="hover:bg-surface-2 flex items-center gap-3 rounded-lg p-1">
                        <Avatar name={r.name} hue={r.hue} size={30} />
                        <span className="text-sm">
                          <span className="font-medium">{r.name}</span> <span className="text-ink-2">{r.title}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : !manager ? (
              <p className="text-ink-2 text-sm">{t("No reporting line set.")}</p>
            ) : null}
          </Panel>
        </div>

        <div className="space-y-6">
          {canSeePrivate ? (
            <Panel title={self ? t("Your time off this year") : t("Time off this year")}>
              <div className="grid grid-cols-3 gap-4">
                {balances
                  .filter((b) => b.paid && b.entitled > 0)
                  .map((b) => (
                    <div key={b.id}>
                      <p className="text-ink-2 text-sm">{t(b.name)}</p>
                      <p className="font-display tabular text-2xl font-semibold">
                        {b.remaining}
                        <span className="text-ink-3 text-sm font-normal"> / {b.entitled}</span>
                      </p>
                    </div>
                  ))}
              </div>
            </Panel>
          ) : null}

          {canSeePay && (salary || canEditPay) && rules ? (
            <Panel
              title={t("Compensation")}
              action={
                canEditPay ? (
                  <SalaryEditor
                    employeeId={emp.id}
                    currency={office?.currency ?? org.currency}
                    annualPay={salary?.annualPay ?? null}
                    effectiveFrom={salary?.effectiveFrom ?? today}
                    options={rules.options}
                    values={safeJson(salary?.options, {})}
                  />
                ) : (
                  <span className="text-ink-3 text-xs">
                    {pay.isConfidential(emp.id) ? t("Confidential: only them and admins") : t("Only them, managers above them and HR with pay access")}
                  </span>
                )
              }
            >
              <PayReveal employeeId={emp.id} self={self} what="salary">
                {salary && slip ? (
                  <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-ink-2">{t("Annual pay")}</dt>
                      <dd className="font-display tabular text-xl font-semibold">{fmt.money(salary.annualPay, salary.currency)}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-2">{t("Monthly gross")}</dt>
                      <dd className="font-display tabular text-xl font-semibold">{fmt.money(slip.gross, rules.currency)}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-2">{t("Take-home")}</dt>
                      <dd className="font-display tabular text-xl font-semibold">{fmt.money(slip.net, rules.currency)}</dd>
                    </div>
                    <div>
                      <dt className="text-ink-2">{t("Monthly cost")}</dt>
                      <dd className="font-display tabular text-xl font-semibold">{fmt.money(slip.employerCost, rules.currency)}</dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-ink-2 text-sm">{t("No salary set yet, so they're left out of payroll.")}</p>
                )}
                {band && salary ? (
                  <div className="border-line mt-4 border-t pt-3">
                    <div className="flex flex-wrap justify-between gap-2 text-sm">
                      <span className="font-medium">
                        {band.level} · {band.name}
                      </span>
                      <span className="text-ink-2 tabular">
                        {t("compa-ratio")} {(await compaRatio(salary.annualPay, band.mid)).toFixed(2)}
                      </span>
                    </div>
                    <BandBar pay={salary.annualPay} band={band} className="mt-2" />
                    <div className="text-ink-3 tabular mt-1 flex justify-between text-xs">
                      <span>{fmt.money(band.min, band.currency)}</span>
                      <span>{fmt.money(band.max, band.currency)}</span>
                    </div>
                  </div>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                  {pay.canPropose(emp.id) ? (
                    <Link href={`/pay?propose=1&for=${emp.id}`} className="text-ink-2 hover:text-ink inline-block text-sm underline">
                      {t("Propose a raise or promotion")}
                    </Link>
                  ) : null}
                  {canEditPay && emp.status !== "exited" ? (
                    <SetBand
                      employeeId={emp.id}
                      current={emp.bandId}
                      bands={bandChoices.map((b) => ({ id: b.id, name: b.name, level: b.level, min: b.min, max: b.max, currency: b.currency }))}
                    />
                  ) : null}
                </div>
                <p className="text-ink-3 mt-3 text-xs">{rules.name}</p>
                {revisions.length ? (
                  <details className="mt-4 text-sm">
                    <summary className="text-ink-2 cursor-pointer">{t("Salary history")}</summary>
                    <ol className="mt-2 space-y-1.5">
                      {revisions.map((r) => (
                        <li key={r.id} className="flex flex-wrap items-baseline gap-x-2">
                          <span className="tabular text-ink-3 w-24 shrink-0">{fmt.date(r.effectiveFrom)}</span>
                          <span className="tabular font-medium">{fmt.money(r.annualPay, r.currency)}</span>
                          {r.previousPay ? (
                            <span className={`tabular text-xs ${r.annualPay >= r.previousPay ? "text-good" : "text-bad"}`}>
                              {r.annualPay >= r.previousPay ? "+" : ""}
                              {Math.round(((r.annualPay - r.previousPay) / r.previousPay) * 1000) / 10}%
                            </span>
                          ) : null}
                          {r.reason ? <span className="text-ink-3 text-xs">· {r.reason}</span> : null}
                        </li>
                      ))}
                    </ol>
                  </details>
                ) : null}
              </PayReveal>
            </Panel>
          ) : null}

          {canSeePay && (hr || adjustments.length || loans.length) ? (
            <Panel
              title={t("Pay extras")}
              action={
                <div className="flex flex-wrap items-center gap-1">
                  {hr ? <AddPayItem employeeId={emp.id} currency={office?.currency ?? org.currency} month={today.slice(0, 7)} /> : null}
                  {hr ? <AddLoan employeeId={emp.id} currency={office?.currency ?? org.currency} month={today.slice(0, 7)} /> : null}
                  <Link className="link text-sm" href={`/payroll/statement/${emp.id}`}>
                    {t("Tax statement")}
                  </Link>
                  {hr && (emp.status === "offboarding" || emp.status === "exited") ? (
                    <Link className="link ml-2 text-sm" href={`/payroll/settlement/${emp.id}`}>
                      {t("Final settlement")}
                    </Link>
                  ) : null}
                </div>
              }
            >
              <PayReveal employeeId={emp.id} self={self} what="extras">
                {adjustments.length || loans.length ? (
                  <ul className="divide-line divide-y text-sm">
                    {adjustments.map((a) => (
                      <li key={a.id} className="flex items-center gap-3 py-2">
                        <span className="tabular text-ink-3 w-16 shrink-0">{a.month}</span>
                        <span className="min-w-0 flex-1 truncate">
                          {a.label} <span className="text-ink-3 text-xs">· {t(a.kind)}</span>
                        </span>
                        <span className={`tabular ${a.kind === "deduction" ? "text-bad" : ""}`}>
                          {a.kind === "deduction" ? "−" : ""}
                          {fmt.money(a.amount, a.currency)}
                        </span>
                        {hr ? <RemovePayItem id={a.id} /> : null}
                      </li>
                    ))}
                    {loans.map((l) => (
                      <li key={l.id} className="flex items-center gap-3 py-2">
                        <span className="tabular text-ink-3 w-16 shrink-0">{l.startMonth}</span>
                        <span className="min-w-0 flex-1 truncate">
                          {l.kind === "advance" ? t("Salary advance") : t("Loan")} {fmt.money(l.principal, l.currency)}
                          <span className="text-ink-3 text-xs"> · {t("{amount} a month", { amount: fmt.money(l.instalment, l.currency) })}</span>
                        </span>
                        <Pill t={l.status === "active" ? "info" : "neutral"}>{t(l.status)}</Pill>
                        {hr && l.status === "active" ? <RemovePayItem id={l.id} loan /> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-ink-2 text-sm">{t("Bonuses, arrears, deductions and loans show here and on the payslip.")}</p>
                )}
              </PayReveal>
            </Panel>
          ) : null}

          {canSeePrivate && (docs.length || isPeopleTeam(user)) ? (
            <Panel
              title={t("Documents")}
              bodyClassName="p-0"
              action={isPeopleTeam(user) && templates.length ? <SendDocument employeeId={emp.id} name={emp.name} templates={templates} /> : null}
            >
              {docs.length ? (
                <ul className="divide-line divide-y text-sm">
                  {docs.map(({ d, sig }) => (
                    <li key={d.id}>
                      <Link href={`/documents/${d.id}`} className="hover:bg-surface-2 flex items-center gap-3 px-5 py-2.5">
                        <FileText className="text-ink-3 size-4" aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{d.title}</span>
                        {sig ? <StatusPill status={sig === "signed" ? "signed" : sig} /> : null}
                        <span className="text-ink-3 text-xs">{fmt.date(d.createdAt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-2 px-5 py-4 text-sm">{t("No documents yet.")}</p>
              )}
            </Panel>
          ) : null}

          <Panel
            title={t("Goals this quarter")}
            action={
              <Link className="link text-sm" href="/performance">
                {t("Goals & reviews")}
              </Link>
            }
          >
            {objectives.size ? (
              <ul className="space-y-4">
                {[...objectives.entries()].map(([oid, o]) => {
                  const p = o.p.reduce((a, b) => a + b, 0) / o.p.length;
                  return (
                    <li key={oid}>
                      <div className="mb-1.5 flex justify-between gap-3 text-sm">
                        <span className="font-medium">{o.title}</span>
                        <span className="text-ink-2 tabular">{Math.round(p * 100)}%</span>
                      </div>
                      <Progress value={p} tone={p >= 0.7 ? "teal" : p >= 0.4 ? "marigold" : "rose"} label={o.title} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-ink-2 text-sm">{t("No goals set this quarter.")}</p>
            )}
          </Panel>

          {kudos.length ? (
            <Panel title={t("Kudos received")}>
              <ul className="space-y-3">
                {kudos.map((k) => (
                  <li key={k.k.id} className="flex gap-3 text-sm">
                    <Avatar name={k.from} hue={k.fromHue} size={28} />
                    <p>
                      <span className="font-medium">{k.from}</span> <span className="text-ink-3">· {t(k.k.value)}</span>
                      <span className="text-ink-2 block">{k.k.message}</span>
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {canSeePrivate && assets.length ? (
            <Panel title={t("Equipment")} bodyClassName="p-0">
              <ul className="divide-line divide-y text-sm">
                {assets.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3 px-5 py-2.5">
                    <span>{a.name}</span>
                    <span className="text-ink-3 tabular">{a.tag}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}
