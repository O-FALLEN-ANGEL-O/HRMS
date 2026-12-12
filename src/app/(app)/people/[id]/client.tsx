"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil, DoorOpen, KeyRound, Wallet, FilePlus2 } from "lucide-react";
import { startOffboarding, updateEmployee, accessLink } from "@/app/actions/people";
import { saveSalary } from "@/app/actions/payroll";
import { generateDocument } from "@/app/actions/documents";
import { FormDialog } from "@/components/form-dialog";
import { Button, Dialog, DialogContent, Field, SubmitButton } from "@/components/ui";
import { CopyLink } from "@/components/copy-link";
import { addDays } from "@/lib/utils";
import { useFmt, useT } from "@/lib/i18n/client";
import type { PayrollRules } from "@/lib/payroll/engine";

type Emp = {
  id: string;
  title: string;
  email: string;
  departmentId: string | null;
  managerId: string | null;
  officeId: string | null;
  role: string;
  employmentType: string;
  phone: string | null;
  bio: string | null;
  skills: string | null;
};

export function LocalTime({ timeZone }: { timeZone: string }) {
  const fmt = useFmt();
  const [now, setNow] = useState<string>("");
  useEffect(() => {
    const tick = () => setNow(`${fmt.time(new Date().toISOString(), timeZone)} (${fmt.zoneName(timeZone)})`);
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [fmt, timeZone]);
  return <span suppressHydrationWarning>{now || "—"}</span>;
}

export function EditProfile({
  emp,
  hr,
  departments,
  offices,
  people,
}: {
  emp: Emp;
  hr: boolean;
  departments: { id: string; name: string }[];
  offices: { id: string; name: string }[];
  people: { id: string; name: string }[];
}) {
  const t = useT();
  return (
    <FormDialog
      side="right"
      title={hr ? t("Edit employee") : t("Edit your profile")}
      action={updateEmployee}
      trigger={
        <Button variant="outline">
          <Pencil aria-hidden /> {t("Edit")}
        </Button>
      }
    >
      {() => (
        <>
          <input type="hidden" name="id" value={emp.id} />
          {hr ? (
            <>
              <Field label={t("Job title")} htmlFor="title">
                <input id="title" name="title" className="field" defaultValue={emp.title} required />
              </Field>
              <Field label={t("Work email")} htmlFor="email">
                <input id="email" name="email" type="email" className="field" defaultValue={emp.email} required />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("Team")} htmlFor="departmentId">
                  <select id="departmentId" name="departmentId" className="field" defaultValue={emp.departmentId ?? ""}>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Reports to")} htmlFor="managerId">
                  <select id="managerId" name="managerId" className="field" defaultValue={emp.managerId ?? ""}>
                    <option value="">{t("No manager")}</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("Office")} htmlFor="officeId" hint={t("Sets their time zone, holidays, leave and payroll country.")}>
                  <select id="officeId" name="officeId" className="field" defaultValue={emp.officeId ?? ""}>
                    {offices.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Type")} htmlFor="employmentType">
                  <select id="employmentType" name="employmentType" className="field" defaultValue={emp.employmentType}>
                    <option value="full_time">{t("Full-time")}</option>
                    <option value="part_time">{t("Part-time")}</option>
                    <option value="contract">{t("Contract")}</option>
                    <option value="intern">{t("Intern")}</option>
                  </select>
                </Field>
              </div>
              <Field label={t("Access")} htmlFor="role">
                <select id="role" name="role" className="field" defaultValue={emp.role}>
                  <option value="employee">{t("Employee")}</option>
                  <option value="manager">{t("Manager")}</option>
                  <option value="recruiter">{t("Recruiter")}</option>
                  <option value="hr">{t("HR")}</option>
                  <option value="admin">{t("Admin")}</option>
                </select>
              </Field>
            </>
          ) : null}
          <Field label={t("Phone")} htmlFor="phone">
            <input id="phone" name="phone" type="tel" className="field" defaultValue={emp.phone ?? ""} />
          </Field>
          <Field label={t("About")} htmlFor="bio" hint={t("A line or two your colleagues will see.")}>
            <textarea id="bio" name="bio" className="field min-h-20" defaultValue={emp.bio ?? ""} maxLength={400} />
          </Field>
          <Field label={t("Skills")} htmlFor="skills" hint={t("Separate with commas.")}>
            <input id="skills" name="skills" className="field" defaultValue={emp.skills ?? ""} />
          </Field>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Saving")}>{t("Save changes")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function AccessLink({ id, hasPassword }: { id: string; hasPassword: boolean }) {
  const t = useT();
  const [url, setUrl] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await accessLink(id);
            if (r.ok && r.data) setUrl(r.data.url);
            else if (!r.ok) toast.error(r.error);
          })
        }
      >
        <KeyRound aria-hidden /> {hasPassword ? t("Reset access") : t("Invite link")}
      </Button>
      <Dialog open={!!url} onOpenChange={(o) => !o && setUrl(null)}>
        <DialogContent title={hasPassword ? t("Password reset link") : t("Invite link")}>{url ? <CopyLink url={url} /> : null}</DialogContent>
      </Dialog>
    </>
  );
}

export function SalaryEditor({
  employeeId,
  currency,
  annualPay,
  effectiveFrom,
  options,
  values,
}: {
  employeeId: string;
  currency: string;
  annualPay: number | null;
  effectiveFrom: string;
  options: PayrollRules["options"];
  values: Record<string, unknown>;
}) {
  const t = useT();
  return (
    <FormDialog
      title={t("Salary")}
      description={t("Annual pay in {currency}. Payroll uses it from the next run.", { currency })}
      action={saveSalary}
      trigger={
        <Button variant="ghost" size="sm">
          <Wallet aria-hidden /> {annualPay ? t("Change") : t("Set salary")}
        </Button>
      }
    >
      {() => (
        <>
          <input type="hidden" name="employeeId" value={employeeId} />
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Annual pay ({currency})", { currency })} htmlFor="annualPay">
              <input
                id="annualPay"
                name="annualPay"
                type="number"
                step="any"
                min={1}
                required
                className="field tabular"
                defaultValue={annualPay ?? undefined}
              />
            </Field>
            <Field label={t("Effective from")} htmlFor="effectiveFrom">
              <input id="effectiveFrom" name="effectiveFrom" type="date" required className="field" defaultValue={effectiveFrom} />
            </Field>
          </div>
          {options.map((o) =>
            o.type === "boolean" ? (
              <label key={o.key} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  name={`opt_${o.key}`}
                  className="mt-0.5 size-4 accent-[var(--ink)]"
                  defaultChecked={Boolean(values[o.key] ?? o.default)}
                />
                <span>
                  {t(o.label)}
                  {o.help ? <span className="text-ink-3 block text-xs">{t(o.help)}</span> : null}
                </span>
              </label>
            ) : (
              <Field key={o.key} label={t(o.label)} htmlFor={`opt_${o.key}`} hint={o.help ? t(o.help) : undefined}>
                {o.type === "select" ? (
                  <select id={`opt_${o.key}`} name={`opt_${o.key}`} className="field" defaultValue={String(values[o.key] ?? o.default)}>
                    {(o.choices ?? []).map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={`opt_${o.key}`}
                    name={`opt_${o.key}`}
                    type="number"
                    step="any"
                    className="field"
                    defaultValue={String(values[o.key] ?? o.default)}
                  />
                )}
              </Field>
            ),
          )}
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Saving")}>{t("Save salary")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function SendDocument({ employeeId, name, templates }: { employeeId: string; name: string; templates: { id: string; name: string }[] }) {
  const t = useT();
  return (
    <FormDialog
      title={t("Create a document for {name}", { name: name.split(" ")[0]! })}
      description={t("Fills a template with their details. Ask them to sign it, or just share it.")}
      action={generateDocument}
      trigger={
        <Button variant="ghost" size="sm">
          <FilePlus2 aria-hidden /> {t("New")}
        </Button>
      }
    >
      {() => (
        <>
          <input type="hidden" name="employeeId" value={employeeId} />
          <Field label={t("Template")} htmlFor="templateId">
            <select id="templateId" name="templateId" className="field">
              {templates.map((x) => (
                <option key={x.id} value={x.id}>
                  {t(x.name)}
                </option>
              ))}
            </select>
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="sign" defaultChecked className="size-4 accent-[var(--ink)]" /> {t("Ask them to sign it")}
          </label>
          <Field label={t("Message (optional)")} htmlFor="message">
            <textarea id="message" name="message" className="field min-h-16" maxLength={400} />
          </Field>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Creating")}>{t("Create")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function Offboard({ id, name, today }: { id: string; name: string; today: string }) {
  const t = useT();
  return (
    <FormDialog
      title={t("Start {name}'s exit", { name: name.split(" ")[0]! })}
      description={t("Sets their last working day and creates the exit checklist: handover, exit interview, asset return, access removal and settlement.")}
      action={startOffboarding}
      trigger={
        <Button variant="danger">
          <DoorOpen aria-hidden /> {t("Start exit")}
        </Button>
      }
    >
      {() => (
        <>
          <input type="hidden" name="id" value={id} />
          <Field label={t("Last working day")} htmlFor="exitOn">
            <input id="exitOn" name="exitOn" type="date" className="field" required defaultValue={addDays(today, 30)} min={today} />
          </Field>
          <Field label={t("Reason (private)")} htmlFor="reason">
            <select id="reason" name="reason" className="field" defaultValue="Resigned">
              <option value="Resigned">{t("Resigned")}</option>
              <option value="End of contract">{t("End of contract")}</option>
              <option value="Internship completed">{t("Internship completed")}</option>
              <option value="Other">{t("Other")}</option>
            </select>
          </Field>
          <div className="flex justify-end">
            <SubmitButton variant="danger" pendingLabel={t("Starting")}>
              {t("Start exit")}
            </SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}
