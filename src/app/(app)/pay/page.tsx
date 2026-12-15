import { desc, eq, ne } from "drizzle-orm";
import { BadgeIndianRupee, CircleCheck, Scale } from "lucide-react";
import Link from "@/components/link";
import { getDb, schema } from "@/db/client";
import { hasCompAccess, requireUser } from "@/lib/auth";
import { KIND_LABEL, STEP_LABEL, parseRoute, visibleChanges } from "@/lib/comp";
import { compaRatio } from "@/lib/comp/engine";
import { getT } from "@/lib/i18n/server";
import { getFmt, getOrg } from "@/lib/org";
import { payAccess } from "@/lib/pay-access";
import { Avatar, EmptyState, PageHeader, Panel, Pill, StatusPill } from "@/components/ui";
import { PayReveal } from "@/components/pay-reveal";
import { BandBar, BandDialog, Decide, NewCycleDialog, ProposeDialog, Withdraw } from "./client";

export const metadata = { title: "Compensation" };

export default async function PayPage({ searchParams }: { searchParams: Promise<{ change?: string; for?: string }> }) {
  const user = await requireUser();
  const [t, fmt, org, sp, db, access] = await Promise.all([getT(), getFmt(), getOrg(), searchParams, getDb(), payAccess(user)]);
  const today = fmt.today();
  const comp = hasCompAccess(user);

  const [people, bands, mine, myPay, cycles, reviewCycles] = await Promise.all([
    db
      .select({
        id: schema.employees.id,
        name: schema.employees.name,
        title: schema.employees.title,
        bandId: schema.employees.bandId,
        pay: schema.salaryStructures.annualPay,
        currency: schema.salaryStructures.currency,
        country: schema.offices.country,
      })
      .from(schema.employees)
      .innerJoin(schema.salaryStructures, eq(schema.salaryStructures.employeeId, schema.employees.id))
      .leftJoin(schema.offices, eq(schema.employees.officeId, schema.offices.id))
      .where(ne(schema.employees.status, "exited"))
      .orderBy(schema.employees.name),
    db.select().from(schema.payBands).orderBy(schema.payBands.country, schema.payBands.level),
    visibleChanges(user),
    db.query.salaryStructures.findFirst({ where: eq(schema.salaryStructures.employeeId, user.id) }),
    db.select().from(schema.compCycles).orderBy(desc(schema.compCycles.createdAt)),
    db.selectDistinct({ cycle: schema.reviews.cycle }).from(schema.reviews).orderBy(desc(schema.reviews.cycle)),
  ]);
  const proposable = people.filter((p) => access.canPropose(p.id)).map((p) => ({ ...p, country: p.country ?? org.country }));
  const band = new Map(bands.map((b) => [b.id, b]));
  const myBand = user.bandId ? band.get(user.bandId) : undefined;
  const myCompa = myPay && myBand ? await compaRatio(myPay.annualPay, myBand.mid) : 0;
  const waiting = mine.filter((c) => c.canDecide);
  const others = mine.filter((c) => !c.canDecide && c.c.employeeId !== user.id);
  const myHistory = mine.filter((c) => c.c.employeeId === user.id && c.c.status === "approved");
  const myCountries = new Set(proposable.map((p) => p.country));
  const visibleCycles = cycles.filter((c) => comp || (c.status !== "draft" && myCountries.has(c.country)));
  const showBands = comp || user.reportCount > 0;
  const countries = [...new Set([org.country, ...org.offices.map((o) => o.country)])];
  const names = new Map(people.map((p) => [p.id, p.name]));
  const members = new Map<string, number>();
  for (const p of people) if (p.bandId) members.set(p.bandId, (members.get(p.bandId) ?? 0) + 1);

  const changeCard = async (r: (typeof mine)[number]) => {
    const b = r.c.newBandId ? band.get(r.c.newBandId) : undefined;
    const route = parseRoute(r.c);
    const [before, after] = b ? await Promise.all([compaRatio(r.c.currentPay, b.mid), compaRatio(r.c.proposedPay, b.mid)]) : [0, 0];
    return (
      <li key={r.c.id} id={r.c.id} className={`px-5 py-4 ${sp.change === r.c.id ? "bg-marigold-soft/40" : ""}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={r.name} hue={r.hue} size={36} />
            <div className="min-w-0">
              <p className="font-medium">
                <Link href={`/people/${r.c.employeeId}`} className="hover:underline">
                  {r.name}
                </Link>
                <span className="text-ink-3 font-normal"> · {t(KIND_LABEL[r.c.kind])}</span>
              </p>
              <p className="text-ink-2 text-sm">
                {r.c.newTitle ? `${r.title} → ${r.c.newTitle}` : r.title} · {t("from {date}", { date: fmt.date(r.c.effectiveFrom) })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Pill t={r.c.pct > 15 ? "warn" : "info"}>+{r.c.pct.toFixed(1)}%</Pill>
            <StatusPill status={r.c.status} />
          </div>
        </div>
        <PayReveal employeeId={r.c.employeeId} self={r.c.employeeId === user.id} what="raise">
          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <p className="tabular">
              {fmt.money(r.c.currentPay, r.c.currency)} → <strong>{fmt.money(r.c.proposedPay, r.c.currency)}</strong>
            </p>
            {b ? (
              <p className="text-ink-2 tabular">
                {b.level} {b.name} · {t("compa-ratio")} {before.toFixed(2)} → {after.toFixed(2)}
              </p>
            ) : null}
          </div>
        </PayReveal>
        <p className="text-ink-2 mt-2 text-sm">{r.c.reason}</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-ink-3 text-xs">
            {t("Proposed by {name}", { name: names.get(r.c.proposedBy) ?? "—" })}
            {r.c.status === "pending" && route.length ? ` · ${t("waiting for {who}", { who: route.map((s) => t(STEP_LABEL[s])).join(" → ") })}` : ""}
            {r.c.status === "approved" && !r.c.appliedAt ? ` · ${t("takes effect on {date}", { date: fmt.date(r.c.effectiveFrom) })}` : ""}
            {r.c.decisionNote ? ` · “${r.c.decisionNote}”` : ""}
          </p>
          {r.canDecide ? <Decide id={r.c.id} /> : r.c.status === "pending" && r.c.proposedBy === user.id ? <Withdraw id={r.c.id} /> : null}
        </div>
      </li>
    );
  };

  return (
    <>
      <PageHeader
        title={t("Compensation")}
        description={t(
          "Raises, promotions, pay bands and merit reviews. Pay is visible only to the person, the managers above them and people with compensation access.",
        )}
        actions={<ProposeDialog people={proposable} bands={bands} today={today} preselect={proposable.some((p) => p.id === sp.for) ? sp.for : undefined} />}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          {waiting.length ? (
            <Panel title={t("Waiting for you")} action={<Pill t="warn">{waiting.length}</Pill>} bodyClassName="p-0">
              <ul className="divide-line divide-y">{await Promise.all(waiting.map(changeCard))}</ul>
            </Panel>
          ) : null}
          {proposable.length || others.length ? (
            <Panel title={comp ? t("All pay changes") : t("Your proposals")} bodyClassName="p-0">
              {others.length ? (
                <ul className="divide-line divide-y">{await Promise.all(others.slice(0, 30).map(changeCard))}</ul>
              ) : (
                <EmptyState icon={<Scale />} title={t("No pay changes yet")}>
                  {t("Propose a raise or promotion for someone in your team. Their manager's manager and HR approve it before they're told.")}
                </EmptyState>
              )}
            </Panel>
          ) : null}
          {comp || visibleCycles.length ? (
            <Panel
              title={t("Merit reviews")}
              action={comp ? <NewCycleDialog countries={countries} reviewCycles={reviewCycles.map((r) => r.cycle)} today={today} /> : null}
              bodyClassName="p-0"
            >
              {visibleCycles.length ? (
                <ul className="divide-line divide-y">
                  {visibleCycles.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                      <div>
                        <Link href={`/pay/cycles/${c.id}`} className="font-medium hover:underline">
                          {c.name}
                        </Link>
                        <p className="text-ink-2 text-sm">
                          {c.country} · {t("budget {n}%", { n: c.budgetPct })} · {t("from {date}", { date: fmt.date(c.effectiveFrom) })}
                        </p>
                      </div>
                      <Pill t={c.status === "open" ? "warn" : c.status === "released" ? "good" : "neutral"}>
                        {t(c.status === "open" ? "Open for proposals" : c.status === "released" ? "Released" : "Draft")}
                      </Pill>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-2 px-5 py-5 text-sm">{t("No merit reviews yet.")}</p>
              )}
            </Panel>
          ) : null}
        </div>

        <div className="min-w-0 space-y-6">
          <Panel title={t("Your pay")}>
            {myPay ? (
              <PayReveal employeeId={user.id} self what="own pay">
                <p className="font-display tabular text-2xl font-semibold">{fmt.money(myPay.annualPay, myPay.currency)}</p>
                <p className="text-ink-2 text-sm">{t("a year, since {date}", { date: fmt.date(myPay.effectiveFrom) })}</p>
                {myBand ? (
                  <div className="mt-4">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium">
                        {myBand.level} · {myBand.name}
                      </span>
                      <span className="text-ink-2 tabular">
                        {t("compa-ratio")} {myCompa.toFixed(2)}
                      </span>
                    </div>
                    <BandBar pay={myPay.annualPay} band={myBand} className="mt-2" />
                    <div className="text-ink-3 tabular mt-1 flex justify-between text-xs">
                      <span>{fmt.money(myBand.min, myBand.currency)}</span>
                      <span>
                        {t("mid")} {fmt.money(myBand.mid, myBand.currency)}
                      </span>
                      <span>{fmt.money(myBand.max, myBand.currency)}</span>
                    </div>
                  </div>
                ) : (
                  <p className="text-ink-3 mt-3 text-sm">{t("You're not in a pay band yet.")}</p>
                )}
              </PayReveal>
            ) : (
              <p className="text-ink-2 text-sm">{t("No salary on file yet.")}</p>
            )}
            {myHistory.length ? (
              <ul className="border-line mt-4 space-y-2 border-t pt-3 text-sm">
                {myHistory.map((h) => (
                  <li key={h.c.id} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <CircleCheck className="text-teal size-4" aria-hidden /> {t(KIND_LABEL[h.c.kind])}, {fmt.date(h.c.effectiveFrom)}
                    </span>
                    {h.c.letterId ? (
                      <Link href={`/documents/${h.c.letterId}`} className="text-ink-2 text-xs underline">
                        {t("Letter")}
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </Panel>

          {showBands ? (
            <Panel title={t("Pay bands")} action={comp ? <BandDialog countries={countries} /> : null} bodyClassName="p-0">
              {bands.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-ink-3 border-line border-b text-xs">
                        <th className="px-5 py-2 text-start font-medium">{t("Band")}</th>
                        <th className="px-2 py-2 text-end font-medium">{t("Range")}</th>
                        <th className="px-5 py-2 text-end font-medium">{t("People")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-line divide-y">
                      {bands.map((b) => (
                        <tr key={b.id}>
                          <td className="px-5 py-2">
                            <span className="font-medium">
                              {b.country} {b.level}
                            </span>{" "}
                            <span className="text-ink-2">{b.name}</span>
                            {comp ? <span className="ms-2">{<BandDialog countries={countries} band={b} />}</span> : null}
                          </td>
                          <td className="tabular px-2 py-2 text-end whitespace-nowrap">
                            {fmt.money(b.min, b.currency)} – {fmt.money(b.max, b.currency)}
                          </td>
                          <td className="px-5 py-2 text-end">
                            <span className="tabular">{members.get(b.id) ?? 0}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState icon={<BadgeIndianRupee />} title={t("No pay bands yet")}>
                  {t("Bands give everyone a range for their level, and managers a compa-ratio to plan raises against.")}
                </EmptyState>
              )}
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
