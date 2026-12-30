"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Download, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import {
  deleteOffice,
  resetDemo,
  saveDepartment,
  saveLeaveType,
  saveOffice,
  addHoliday,
  updateCompany,
  updateFxRates,
  updatePolicy,
  deleteCompany,
  savePayPrivacy,
} from "@/app/actions/settings";
import { FormDialog } from "@/components/form-dialog";
import { ConflictNote, type Conflict } from "@/components/conflict-note";
import { restoreForm } from "@/lib/form-restore";
import { deletedToast } from "@/lib/undo-toast";
import { Button, Field, SubmitButton } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { weekendLabel } from "@/lib/countries";

type Result = { ok: true; message?: string } | { ok: false; error: string; conflict?: Conflict } | null;

function useToastResult(state: Result) {
  const t = useT();
  useEffect(() => {
    if (!state) return;
    state.ok ? toast.success(t(state.message ?? "Saved.")) : toast.error(t(state.error));
  }, [state, t]);
}

export function CompanyForm({
  org,
  currencies,
  timezones,
  locales,
  languages,
}: {
  org: {
    version: number;
    name: string;
    currency: string;
    timezone: string;
    locale: string;
    language: string;
    weekStart: number;
    shifts: boolean;
    documents: boolean;
    timesheets: boolean;
    learning: boolean;
  };
  currencies: string[];
  timezones: string[];
  locales: string[];
  languages: { code: string; name: string }[];
}) {
  const t = useT();
  const form = useRef<HTMLFormElement>(null);
  const sent = useRef<FormData | null>(null);
  const [state, action] = useActionState(async (prev: unknown, fd: FormData) => {
    sent.current = fd;
    const r = await updateCompany(prev, fd);
    if (!r.ok) restoreForm(form, fd);
    return r;
  }, null);
  useToastResult(state);
  const days = [0, 1, 6];
  return (
    <form ref={form} action={action} className="space-y-4">
      <input type="hidden" name="version" value={org.version} />
      <Field label={t("Company name")} htmlFor="name">
        <input id="name" name="name" className="field" defaultValue={org.name} required />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Reporting currency")} htmlFor="currency" hint={t("Company-wide totals are shown in this currency.")}>
          <select id="currency" name="currency" className="field" defaultValue={org.currency}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label={t("Head office time zone")} htmlFor="timezone">
          <select id="timezone" name="timezone" className="field" defaultValue={org.timezone}>
            {timezones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </Field>
        <Field label={t("Number and date format")} htmlFor="locale">
          <select id="locale" name="locale" className="field" defaultValue={org.locale}>
            {locales.map((l) => (
              <option key={l} value={l}>
                {l} — {new Intl.NumberFormat(l).format(1234567.89)} ·{" "}
                {new Intl.DateTimeFormat(l, { dateStyle: "medium" }).format(new Date(Date.UTC(2026, 11, 31)))}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("Default language")} htmlFor="language" hint={t("People can still pick their own.")}>
          <select id="language" name="language" className="field" defaultValue={org.language}>
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("Weeks start on")} htmlFor="weekStart">
          <select id="weekStart" name="weekStart" className="field" defaultValue={org.weekStart}>
            {days.map((d) => (
              <option key={d} value={d}>
                {weekendLabel([d])}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <fieldset className="space-y-2">
        <legend className="label">{t("Features")}</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="shifts" defaultChecked={org.shifts} className="size-4 accent-[var(--ink)]" /> {t("Shifts and rosters")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="timesheets" defaultChecked={org.timesheets} className="size-4 accent-[var(--ink)]" /> {t("Timesheets and projects")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="learning" defaultChecked={org.learning} className="size-4 accent-[var(--ink)]" /> {t("Learning and training")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="documents" defaultChecked={org.documents} className="size-4 accent-[var(--ink)]" /> {t("Documents and e-signatures")}
        </label>
      </fieldset>
      {state && !state.ok && state.conflict ? <ConflictNote conflict={state.conflict} sent={sent.current} form={form} /> : null}
      <div className="flex justify-end">
        <SubmitButton pendingLabel={t("Saving")}>{t("Save")}</SubmitButton>
      </div>
    </form>
  );
}

export function FxForm({ base, currencies, rates }: { base: string; currencies: string[]; rates: Record<string, number> }) {
  const t = useT();
  const [state, action] = useActionState(updateFxRates, null);
  useToastResult(state);
  return (
    <form action={action} className="space-y-3">
      <p className="text-ink-2 text-sm">{t("Used to add up payroll costs and expenses from other countries in {base}.", { base })}</p>
      {currencies.map((c) => (
        <div key={c} className="flex items-center gap-3">
          <label htmlFor={`fx_${c}`} className="tabular w-28 text-sm">
            1 {c} =
          </label>
          <input id={`fx_${c}`} name={`fx_${c}`} type="number" step="any" min={0} className="field tabular" defaultValue={rates[c] ?? ""} required />
          <span className="text-ink-3 text-sm">{base}</span>
        </div>
      ))}
      <div className="flex justify-end">
        <SubmitButton pendingLabel={t("Saving")}>{t("Save rates")}</SubmitButton>
      </div>
    </form>
  );
}

type Country = { code: string; name: string; flag: string; currency: string; timezone: string; weekend: number[] };

export function OfficeForm({
  office,
  countries,
  timezones,
  currencies,
}: {
  office?: {
    id: string;
    name: string;
    city: string;
    country: string;
    timezone: string;
    currency: string;
    weekend: number[];
    isHq: boolean;
    lat?: number | null;
    lng?: number | null;
    radiusM?: number | null;
    requireSelfie?: boolean;
  };
  countries: Country[];
  timezones: string[];
  currencies: string[];
}) {
  const t = useT();
  const [country, setCountry] = useState(office?.country ?? "IN");
  const c = countries.find((x) => x.code === country);
  const [tz, setTz] = useState(office?.timezone ?? c?.timezone ?? "UTC");
  const [cur, setCur] = useState(office?.currency ?? c?.currency ?? "USD");
  const [weekend, setWeekend] = useState<number[]>(office?.weekend ?? c?.weekend ?? [0, 6]);
  const pick = (code: string) => {
    setCountry(code);
    const x = countries.find((y) => y.code === code);
    if (x) {
      setTz(x.timezone);
      setCur(x.currency);
      setWeekend(x.weekend);
    }
  };
  return (
    <FormDialog
      title={office ? t("Edit office") : t("Add an office")}
      description={office ? undefined : t("Pick the country first: its currency, time zone, weekend and holidays fill in for you.")}
      action={saveOffice}
      trigger={
        office ? (
          <Button variant="ghost" size="sm" aria-label={t("Edit")}>
            <Pencil aria-hidden />
          </Button>
        ) : (
          <Button size="sm" variant="outline">
            <Plus aria-hidden /> {t("Add office")}
          </Button>
        )
      }
    >
      {() => (
        <>
          {office ? <input type="hidden" name="id" value={office.id} /> : null}
          <Field label={t("Country")} htmlFor="country">
            <select id="country" name="country" className="field" value={country} onChange={(e) => pick(e.target.value)}>
              {countries.map((x) => (
                <option key={x.code} value={x.code}>
                  {x.flag} {t(x.name)}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Office name")} htmlFor="oname">
              <input id="oname" name="name" className="field" defaultValue={office?.name} required placeholder={t("e.g. London")} />
            </Field>
            <Field label={t("City")} htmlFor="city">
              <input id="city" name="city" className="field" defaultValue={office?.city} required />
            </Field>
            <Field label={t("Time zone")} htmlFor="tz">
              <select id="tz" name="timezone" className="field" value={tz} onChange={(e) => setTz(e.target.value)}>
                {[...new Set([tz, ...timezones])].map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
            </Field>
            <Field label={t("Pay currency")} htmlFor="cur">
              <select id="cur" name="currency" className="field" value={cur} onChange={(e) => setCur(e.target.value)}>
                {[...new Set([cur, ...currencies])].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
          </div>
          <fieldset>
            <legend className="label">{t("Weekend")}</legend>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <label key={d} className="border-line flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm">
                  <input
                    type="checkbox"
                    name="weekend"
                    value={d}
                    checked={weekend.includes(d)}
                    onChange={(e) => setWeekend((w) => (e.target.checked ? [...w, d] : w.filter((x) => x !== d)))}
                    className="size-4 accent-[var(--ink)]"
                  />
                  {weekendLabel([d])}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isHq" defaultChecked={office?.isHq} className="size-4 accent-[var(--ink)]" /> {t("Headquarters")}
          </label>
          {office ? <ClockInRules office={office} /> : null}
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Saving")}>{office ? t("Save office") : t("Add office")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function DeleteOffice({ id }: { id: string }) {
  return <DeleteButton id={id} action={deleteOffice} confirm="Remove this office?" />;
}

/** Deletes straight away, then offers Undo in the toast (no "Are you sure?" box). `confirm` names the thing for screen readers. */
export function DeleteButton({ id, action, confirm: question }: { id: string; action: (id: string) => Promise<Result & { data?: unknown }>; confirm: string }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={t(question).replace(/\?$/, "")}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await action(id);
          if (r) deletedToast(r, t);
        })
      }
    >
      <Trash2 className="text-rose" aria-hidden />
    </Button>
  );
}

export function LeaveTypeForm({
  countries,
  type,
}: {
  countries: string[];
  type?: {
    id: string;
    name: string;
    code: string;
    annualQuota: number;
    paid: boolean;
    country: string | null;
    accrual?: string;
    carryForwardMax?: number;
    encashable?: boolean;
    duringProbation?: boolean;
    countNonWorking?: boolean;
    noticeDays?: number;
    creditOnly?: boolean;
  };
}) {
  const t = useT();
  return (
    <FormDialog
      title={type ? t("Edit leave type") : t("Add a leave type")}
      action={saveLeaveType}
      trigger={
        type ? (
          <Button variant="ghost" size="sm" aria-label={t("Edit")}>
            <Pencil aria-hidden />
          </Button>
        ) : (
          <Button size="sm" variant="outline">
            <Plus aria-hidden /> {t("Add")}
          </Button>
        )
      }
    >
      {() => (
        <>
          {type ? <input type="hidden" name="id" value={type.id} /> : null}
          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <Field label={t("Name")} htmlFor="ltname">
              <input id="ltname" name="name" className="field" defaultValue={type?.name} required placeholder={t("e.g. Parental leave")} />
            </Field>
            <Field label={t("Code")} htmlFor="ltcode">
              <input id="ltcode" name="code" className="field uppercase" defaultValue={type?.code} required maxLength={6} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Days a year")} htmlFor="quota" hint={t("0 means no fixed limit.")}>
              <input
                id="quota"
                name="annualQuota"
                type="number"
                step="0.5"
                min={0}
                max={365}
                className="field tabular"
                defaultValue={type?.annualQuota ?? 0}
                required
              />
            </Field>
            <Field label={t("Country")} htmlFor="ltcountry">
              <select id="ltcountry" name="country" className="field" defaultValue={type?.country ?? ""}>
                <option value="">{t("All countries")}</option>
                {countries.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="paid" defaultChecked={type?.paid ?? true} className="size-4 accent-[var(--ink)]" /> {t("Paid leave")}
          </label>
          <details
            className="border-line rounded-[10px] border px-3 py-2"
            open={
              !!type &&
              (type.accrual === "monthly" ||
                !!type.carryForwardMax ||
                !!type.noticeDays ||
                type.creditOnly ||
                type.countNonWorking ||
                type.duringProbation === false ||
                type.encashable)
            }
          >
            <summary className="cursor-pointer text-sm font-medium">{t("Rules")}</summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label={t("Earned")} htmlFor="accrual">
                <select id="accrual" name="accrual" className="field" defaultValue={type?.accrual ?? "annual"}>
                  <option value="annual">{t("All on 1 January")}</option>
                  <option value="monthly">{t("Monthly (1/12 each month)")}</option>
                </select>
              </Field>
              <Field label={t("Carry forward up to")} htmlFor="carry" hint={t("Days that roll into next year.")}>
                <input
                  id="carry"
                  name="carryForwardMax"
                  type="number"
                  step="0.5"
                  min={0}
                  max={365}
                  className="field tabular"
                  defaultValue={type?.carryForwardMax ?? 0}
                />
              </Field>
              <Field label={t("Notice needed (days)")} htmlFor="notice">
                <input id="notice" name="noticeDays" type="number" min={0} max={90} className="field tabular" defaultValue={type?.noticeDays ?? 0} />
              </Field>
            </div>
            <div className="mt-3 grid gap-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="duringProbation" defaultChecked={type?.duringProbation ?? true} className="size-4 accent-[var(--ink)]" />{" "}
                {t("Can be taken during probation")}
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="countNonWorking" defaultChecked={type?.countNonWorking ?? false} className="size-4 accent-[var(--ink)]" />{" "}
                {t("Count weekends and holidays inside a request (sandwich rule)")}
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="encashable" defaultChecked={type?.encashable ?? false} className="size-4 accent-[var(--ink)]" />{" "}
                {t("Unused days paid out on exit")}
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="creditOnly" defaultChecked={type?.creditOnly ?? false} className="size-4 accent-[var(--ink)]" />{" "}
                {t("Comp-off: earned only by working on a day off")}
              </label>
            </div>
          </details>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Saving")}>{t("Save")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function HolidayForm({ scopes, today }: { scopes: { value: string; label: string }[]; today: string }) {
  const t = useT();
  return (
    <FormDialog
      title={t("Add a holiday")}
      action={addHoliday}
      trigger={
        <Button size="sm" variant="outline">
          <Plus aria-hidden /> {t("Add")}
        </Button>
      }
    >
      {() => (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Date")} htmlFor="hdate">
              <input id="hdate" name="date" type="date" className="field" defaultValue={today} required />
            </Field>
            <Field label={t("Applies to")} htmlFor="scope">
              <select id="scope" name="scope" className="field">
                {scopes.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={t("Name")} htmlFor="hname">
            <input id="hname" name="name" className="field" required />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="optional" className="size-4 accent-[var(--ink)]" /> {t("Optional (people choose whether to take it)")}
          </label>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Saving")}>{t("Add holiday")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function TeamForm({ team }: { team?: { id: string; name: string } }) {
  const t = useT();
  return (
    <FormDialog
      title={team ? t("Rename team") : t("Add a team")}
      action={saveDepartment}
      trigger={
        team ? (
          <Button variant="ghost" size="sm" aria-label={t("Edit")}>
            <Pencil aria-hidden />
          </Button>
        ) : (
          <Button size="sm" variant="outline">
            <Plus aria-hidden /> {t("Add team")}
          </Button>
        )
      }
    >
      {() => (
        <>
          {team ? <input type="hidden" name="id" value={team.id} /> : null}
          <Field label={t("Name")} htmlFor="tname">
            <input id="tname" name="name" className="field" defaultValue={team?.name} required />
          </Field>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Saving")}>{t("Save")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function PolicyEditor({ policy }: { policy?: { id: string; title: string; body: string; version: number } }) {
  const t = useT();
  const key = policy?.id ?? "new";
  return (
    <FormDialog
      side="right"
      title={policy ? t("Edit policy") : t("Add a policy")}
      description={t("The HR assistant answers from this text, so keep numbers exact.")}
      action={updatePolicy}
      trigger={
        policy ? (
          <Button variant="ghost" size="sm">
            {t("Edit")}
          </Button>
        ) : (
          <Button size="sm" variant="outline">
            <Plus aria-hidden /> {t("Add policy")}
          </Button>
        )
      }
    >
      {() => (
        <>
          {policy ? (
            <>
              <input type="hidden" name="id" value={policy.id} />
              <input type="hidden" name="version" value={policy.version} />
            </>
          ) : null}
          <Field label={t("Title")} htmlFor={`pt-${key}`}>
            <input id={`pt-${key}`} name="title" className="field" defaultValue={policy?.title} required />
          </Field>
          <Field label={t("Policy text")} htmlFor={`pb-${key}`}>
            <textarea id={`pb-${key}`} name="body" className="field min-h-72" defaultValue={policy?.body} required />
          </Field>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Saving")}>{t("Save policy")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function ResetDemo() {
  const t = useT();
  return (
    <form action={resetDemo} onSubmit={(e) => !confirm(t("Reset all demo data now? Everyone will be signed out.")) && e.preventDefault()} className="mt-3">
      <SubmitButton variant="danger" pendingLabel={t("Resetting")}>
        <RotateCcw aria-hidden /> {t("Reset demo data")}
      </SubmitButton>
    </form>
  );
}

/** Export everything, or delete the company for good. */
export function CompanyData({ name, isDemo }: { name: string; isDemo: boolean }) {
  const t = useT();
  const [state, action] = useActionState(deleteCompany, null);
  const [typed, setTyped] = useState("");
  return (
    <div className="space-y-5">
      <div>
        <p className="text-ink-2 text-sm">
          {t(
            "Download everything your company has stored in HR+ as a JSON file: people, leave, attendance, payroll, documents (details, not files), tickets and settings. Passwords are never included.",
          )}
        </p>
        <Button asChild variant="outline" className="mt-3">
          <a href="/api/export" download>
            <Download aria-hidden /> {t("Export company data")}
          </a>
        </Button>
      </div>
      {isDemo ? null : (
        <form action={action} className="border-rose/30 rounded-[10px] border p-4">
          <p className="text-rose text-sm font-semibold">{t("Delete company")}</p>
          <p className="text-ink-2 mt-1 text-sm">
            {t("Deletes every person, record and document in {name}, and signs everyone out. This can't be undone; export first if you need a copy.", { name })}
          </p>
          <label className="label mt-3" htmlFor="confirm-delete">
            {t("Type {name} to confirm", { name })}
          </label>
          <input id="confirm-delete" name="confirm" className="field" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          {state && !state.ok ? (
            <p role="alert" className="text-rose mt-2 text-sm">
              {t(state.error)}
            </p>
          ) : null}
          <SubmitButton variant="danger" className="mt-3" disabled={typed.trim() !== name} pendingLabel={t("Deleting")}>
            <Trash2 aria-hidden /> {t("Delete company permanently")}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}

/** Geofence and selfie settings for one office. */
function ClockInRules({ office }: { office: { lat?: number | null; lng?: number | null; radiusM?: number | null; requireSelfie?: boolean } }) {
  const t = useT();
  const [lat, setLat] = useState(office.lat?.toString() ?? "");
  const [lng, setLng] = useState(office.lng?.toString() ?? "");
  const here = () =>
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        setLat(p.coords.latitude.toFixed(6));
        setLng(p.coords.longitude.toFixed(6));
      },
      () => toast.error(t("Location wasn't shared.")),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  return (
    <details className="border-line rounded-[10px] border px-3 py-2" open={!!office.radiusM || office.requireSelfie}>
      <summary className="cursor-pointer text-sm font-medium">{t("Clock-in rules")}</summary>
      <p className="text-ink-3 mt-2 text-xs">
        {t("Set the office location and a radius to only allow office clock-ins on site. Remote and field clock-ins aren't affected.")}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <Field label={t("Latitude")} htmlFor="olat">
          <input id="olat" name="lat" className="field tabular" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} />
        </Field>
        <Field label={t("Longitude")} htmlFor="olng">
          <input id="olng" name="lng" className="field tabular" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} />
        </Field>
        <Field label={t("Radius (m)")} htmlFor="orad">
          <input id="orad" name="radiusM" type="number" min={25} max={20000} className="field tabular" defaultValue={office.radiusM ?? ""} placeholder="200" />
        </Field>
      </div>
      <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={here}>
        {t("Use my current location")}
      </Button>
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" name="requireSelfie" defaultChecked={office.requireSelfie} className="size-4 accent-[var(--ink)]" />{" "}
        {t("Ask for a selfie at clock-in")}
      </label>
    </details>
  );
}

export function PayPrivacyForm({ view }: { view: "none" | "direct" | "chain" }) {
  const t = useT();
  const [state, action] = useActionState(savePayPrivacy, null);
  useToastResult(state);
  const options = [
    ["chain", t("Everyone below them"), t("Direct and indirect reports. The usual choice.")],
    ["direct", t("Direct reports only"), t("Skip-level managers don't see pay.")],
    ["none", t("No managers"), t("Only the person, admins and HR with compensation access.")],
  ] as const;
  return (
    <form action={action} className="space-y-3">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("Managers can see the pay of")}</legend>
        {options.map(([v, label, hint]) => (
          <label key={v} className="border-line has-[:checked]:border-ink flex items-start gap-3 rounded-lg border p-3 text-sm">
            <input type="radio" name="managerPayView" value={v} defaultChecked={view === v} className="mt-0.5 accent-[var(--ink)]" />
            <span>
              {label}
              <span className="text-ink-3 block text-xs">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex justify-end">
        <SubmitButton size="sm" pendingLabel={t("Saving")}>
          {t("Save")}
        </SubmitButton>
      </div>
    </form>
  );
}
