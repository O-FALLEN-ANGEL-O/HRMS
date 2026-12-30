"use client";

import Link from "@/components/link";
import { useDeferredValue, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Search, UserPlus, MapPin, Users } from "lucide-react";
import { addEmployee } from "@/app/actions/people";
import { FormDialog } from "@/components/form-dialog";
import { Avatar, Button, EmptyState, Field, Pill, SubmitButton } from "@/components/ui";
import type { DirectoryRow } from "@/lib/queries";
import { addDays, cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import { CopyLink } from "@/components/copy-link";
import { country as countryInfo } from "@/lib/countries";

const ROLE_LABEL: Record<string, string> = { admin: "Admin", hr: "HR", manager: "Manager", employee: "Employee", recruiter: "Recruiter" };

export function Directory({
  people,
  departments,
  offices,
}: {
  people: DirectoryRow[];
  departments: { id: string; name: string; hue: number }[];
  offices: { id: string; name: string; country: string }[];
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [dept, setDept] = useState<string>("all");
  const [office, setOffice] = useState<string>("all");
  const query = useDeferredValue(q.trim().toLowerCase());
  const filtered = useMemo(
    () =>
      people.filter(
        (p) =>
          (dept === "all" || p.departmentId === dept) &&
          (office === "all" || p.officeId === office) &&
          (!query || [p.name, p.title, p.department, p.location, p.code].some((v) => v?.toLowerCase().includes(query))),
      ),
    [people, dept, office, query],
  );
  const PAGE = 60;
  const [shown, setShown] = useState(PAGE);
  const [lastFilter, setLastFilter] = useState(`${dept}|${office}|${query}`);
  if (lastFilter !== `${dept}|${office}|${query}`) {
    setLastFilter(`${dept}|${office}|${query}`);
    setShown(PAGE);
  }
  const visible = filtered.length > shown ? filtered.slice(0, shown) : filtered;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="text-ink-3 pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2" aria-hidden />
          <label htmlFor="people-q" className="sr-only">
            {t("Search people")}
          </label>
          <input id="people-q" className="field ps-9" placeholder={t("Name, role, team or city")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {offices.length > 1 ? (
          <>
            <label htmlFor="people-office" className="sr-only">
              {t("Office")}
            </label>
            <select id="people-office" className="field sm:w-48" value={office} onChange={(e) => setOffice(e.target.value)}>
              <option value="all">{t("All offices")}</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>
                  {countryInfo(o.country).flag} {o.name}
                </option>
              ))}
            </select>
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Filter by team")}>
        <>
          {[{ id: "all", name: t("Everyone"), hue: 0 }, ...departments].map((d) => (
            <button
              key={d.id}
              onClick={() => setDept(d.id)}
              aria-pressed={dept === d.id}
              className={cn(
                "rounded-full border px-3 py-1 text-sm transition-colors",
                dept === d.id ? "border-ink bg-ink text-paper" : "border-line bg-surface text-ink-2 hover:border-line-strong",
              )}
            >
              {d.name}
            </button>
          ))}
        </>
      </div>
      <p className="text-ink-3 text-sm" aria-live="polite">
        {filtered.length === people.length ? t("{n} people", { n: people.length }) : t("{n} of {total} people", { n: filtered.length, total: people.length })}
      </p>
      {filtered.length ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          <AnimatePresence initial={false}>
            {visible.map((p) => (
              <motion.li
                key={p.id}
                // Long directories: cards off screen skip layout and paint until scrolled near.
                className="cv-auto"
                style={{ "--cv-h": "112px" } as React.CSSProperties}
                layout
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.16 }}
              >
                <Link
                  href={`/people/${p.id}`}
                  className="panel hover:border-line-strong flex h-full gap-3 p-4 transition-[border-color,box-shadow] hover:shadow-[var(--shadow)]"
                >
                  <Avatar name={p.name} hue={p.hue} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="text-ink-2 truncate text-sm">{p.title}</p>
                    <div className="text-ink-3 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="inline-flex items-center gap-1">
                        <span className="size-2 rounded-full" style={{ background: `oklch(0.65 0.12 ${p.departmentHue ?? 220})` }} aria-hidden />
                        {p.department}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3" aria-hidden /> {p.country ? `${countryInfo(p.country).flag} ` : ""}
                        {p.location}
                      </span>
                    </div>
                    {p.status !== "active" || p.role !== "employee" ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {p.status !== "active" ? <Pill t="warn">{p.status === "onboarding" ? t("Joining") : t("Leaving")}</Pill> : null}
                        {p.role !== "employee" ? <Pill>{t(ROLE_LABEL[p.role]!)}</Pill> : null}
                      </div>
                    ) : null}
                  </div>
                </Link>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      ) : null}
      {filtered.length > shown ? (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => setShown((n) => n + PAGE)}>
            {t("Show {n} more", { n: Math.min(PAGE, filtered.length - shown) })}
          </Button>
        </div>
      ) : null}
      {filtered.length ? null : (
        <div className="panel">
          <EmptyState icon={<Users />} title={t("No one matches that")}>
            {t("Try a first name, a job title, or clear the filters.")}
          </EmptyState>
        </div>
      )}
    </div>
  );
}

export function AddEmployee({
  departments,
  offices,
  managers,
  today,
  canSetPay = true,
  admin = false,
}: {
  /** Only people with compensation access set pay; others leave it for them. */
  canSetPay?: boolean;
  admin?: boolean;
  departments: { id: string; name: string }[];
  offices: { id: string; name: string; currency: string; isHq: boolean }[];
  managers: { id: string; name: string }[];
  today: string;
}) {
  const t = useT();
  const [officeId, setOfficeId] = useState(offices.find((o) => o.isHq)?.id ?? offices[0]?.id ?? "");
  const currency = offices.find((o) => o.id === officeId)?.currency ?? "";
  return (
    <FormDialog
      openParam="add"
      side="right"
      title={t("Add an employee")}
      description={t("Creates their profile, salary and an onboarding checklist, plus a link for them to sign in.")}
      action={addEmployee}
      success={(data) => (
        <>
          <p className="text-sm">{t("Added. Send them this link to set their password and sign in:")}</p>
          <CopyLink url={(data as { url: string }).url} />
        </>
      )}
      trigger={
        <Button variant="accent">
          <UserPlus aria-hidden /> {t("Add employee")}
        </Button>
      }
    >
      {() => (
        <>
          <Field label={t("Full name")} htmlFor="name">
            <input id="name" name="name" className="field" required autoComplete="off" />
          </Field>
          <Field label={t("Work email")} htmlFor="email">
            <input id="email" name="email" type="email" className="field" required autoComplete="off" />
          </Field>
          <Field label={t("Job title")} htmlFor="title">
            <input id="title" name="title" className="field" required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Team")} htmlFor="departmentId">
              <select id="departmentId" name="departmentId" className="field" required>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Reports to")} htmlFor="managerId">
              <select id="managerId" name="managerId" className="field">
                <option value="">{t("No one")}</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Access")} htmlFor="role">
              <select id="role" name="role" className="field" defaultValue="employee">
                {Object.entries(ROLE_LABEL)
                  .filter(([v]) => admin || v !== "admin")
                  .map(([v, l]) => (
                    <option key={v} value={v}>
                      {t(l)}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label={t("Type")} htmlFor="employmentType">
              <select id="employmentType" name="employmentType" className="field" defaultValue="full_time">
                <option value="full_time">{t("Full-time")}</option>
                <option value="part_time">{t("Part-time")}</option>
                <option value="contract">{t("Contract")}</option>
                <option value="intern">{t("Intern")}</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Joining date")} htmlFor="joinedOn">
              <input id="joinedOn" name="joinedOn" type="date" className="field" required defaultValue={addDays(today, 14)} />
            </Field>
            <Field label={t("Office")} htmlFor="officeId">
              <select id="officeId" name="officeId" className="field" value={officeId} onChange={(e) => setOfficeId(e.target.value)}>
                {offices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {canSetPay ? (
            <Field
              label={t("Annual pay ({currency})", { currency })}
              htmlFor="annualPay"
              hint={t("Paid in the office's currency under that country's payroll rules.")}
            >
              <input id="annualPay" name="annualPay" type="number" inputMode="decimal" step="any" min={1} className="field tabular" required />
            </Field>
          ) : (
            <p className="text-ink-3 text-xs">{t("Someone with compensation access will add their pay.")}</p>
          )}
          <div className="flex justify-end pt-2">
            <SubmitButton variant="accent" pendingLabel={t("Adding")}>
              {t("Add employee")}
            </SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}
