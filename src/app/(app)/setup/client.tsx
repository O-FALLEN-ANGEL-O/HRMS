"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, Download, Upload } from "lucide-react";
import { addTeams, finishSetup, importPeople, saveBasics, setStep, type ImportResult } from "@/app/actions/setup";
import { Button, Field, SubmitButton } from "@/components/ui";
import { CopyLink } from "@/components/copy-link";
import { useT } from "@/lib/i18n/client";

export function NextButton({ step }: { step: number }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <Button disabled={pending} onClick={() => start(() => setStep(step))}>
      {t("Continue")} <ArrowRight className="rtl:-scale-x-100" aria-hidden />
    </Button>
  );
}

export function FinishButton() {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <Button variant="accent" disabled={pending} onClick={() => start(() => finishSetup())}>
      {t("Go to HR+")} <ArrowRight className="rtl:-scale-x-100" aria-hidden />
    </Button>
  );
}

export function BasicsForm({
  org,
  industries,
  sizes,
  languages,
}: {
  org: { name: string; industry: string; size: string; language: string; shifts: boolean; documents: boolean };
  industries: { key: string; label: string }[];
  sizes: string[];
  languages: { code: string; name: string }[];
}) {
  const t = useT();
  const router = useRouter();
  const [state, action] = useActionState(saveBasics, null);
  useEffect(() => {
    if (state?.ok) router.push("?step=2");
    else if (state && !state.ok) toast.error(state.error);
  }, [state, router]);
  return (
    <form action={action} className="space-y-4">
      <Field label={t("Company name")} htmlFor="name">
        <input id="name" name="name" className="field" defaultValue={org.name} required />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("Industry")} htmlFor="industry">
          <select id="industry" name="industry" className="field" defaultValue={org.industry}>
            {industries.map((i) => (
              <option key={i.key} value={i.key}>
                {t(i.label)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("People")} htmlFor="size">
          <select id="size" name="size" className="field" defaultValue={org.size}>
            {sizes.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label={t("Default language")} htmlFor="language">
          <select id="language" name="language" className="field" defaultValue={org.language}>
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <fieldset className="space-y-2">
        <legend className="label">{t("What will you use?")}</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="shifts" defaultChecked={org.shifts} className="size-4 accent-[var(--ink)]" />{" "}
          {t("Shifts and rosters (for teams that work in shifts)")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="documents" defaultChecked={org.documents} className="size-4 accent-[var(--ink)]" /> {t("Documents and e-signatures")}
        </label>
      </fieldset>
      <div className="flex justify-end">
        <SubmitButton pendingLabel={t("Saving")}>
          {t("Continue")} <ArrowRight className="rtl:-scale-x-100" aria-hidden />
        </SubmitButton>
      </div>
    </form>
  );
}

export function TeamsForm() {
  const t = useT();
  const [state, action] = useActionState(addTeams, null);
  useEffect(() => {
    if (!state) return;
    state.ok ? toast.success(state.message) : toast.error(state.error);
  }, [state]);
  return (
    <form action={action} className="flex flex-col gap-2 sm:flex-row">
      <label htmlFor="names" className="sr-only">
        {t("Team names")}
      </label>
      <input id="names" name="names" className="field flex-1" placeholder={t("Add teams, separated by commas")} />
      <SubmitButton variant="outline" pendingLabel={t("Adding")}>
        {t("Add")}
      </SubmitButton>
    </form>
  );
}

const SAMPLE = `name,email,title,team,office,manager_email,joined_on,annual_pay,role
Asha Menon,asha@example.com,Operations Lead,Operations,,,2024-04-01,1800000,manager
Ravi Kumar,ravi@example.com,Associate,Operations,,asha@example.com,2025-01-15,600000,employee`;

export function ImportPeople({ offices }: { offices: string[] }) {
  const t = useT();
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();
  const run = (dry: boolean) =>
    start(async () => {
      const r = await importPeople(csv, dry);
      if (!r.ok) return void toast.error(r.error);
      if (dry) setPreview(r.data ?? null);
      else {
        toast.success(r.message);
        setDone(r.data ?? null);
        setPreview(null);
        setCsv("");
      }
    });
  const download = () => {
    if (!done) return;
    const lines = ["name,email,invite_link", ...done.added.map((a) => `"${a.name}",${a.email},${a.url}`)];
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "invite-links.csv";
    a.click();
  };

  if (done)
    return (
      <div className="space-y-3">
        <p className="text-sm">{t("Send each person their link to set a password. Links work once and expire in 14 days.")}</p>
        <Button variant="outline" onClick={download}>
          <Download aria-hidden /> {t("Download invite links (CSV)")}
        </Button>
        <ul className="max-h-72 space-y-3 overflow-y-auto">
          {done.added.slice(0, 20).map((a) => (
            <li key={a.email}>
              <p className="text-sm font-medium">
                {a.name} <span className="text-ink-3 font-normal">{a.email}</span>
              </p>
              <CopyLink url={a.url} note=" " />
            </li>
          ))}
        </ul>
        <Button variant="ghost" onClick={() => setDone(null)}>
          {t("Import more")}
        </Button>
      </div>
    );

  return (
    <div className="space-y-3">
      <p className="text-ink-2 text-sm">
        {t(
          "Paste a spreadsheet export (CSV) or upload a file. Columns: name, email, title, team, office, manager_email, joined_on (YYYY-MM-DD), annual_pay, role.",
        )}{" "}
        {offices.length ? t("Office can be any of: {list}.", { list: offices.join(", ") }) : null}
      </p>
      <div className="flex flex-wrap gap-2">
        <label className="border-line bg-surface hover:border-line-strong inline-flex cursor-pointer items-center gap-2 rounded-[10px] border px-3 py-2 text-sm">
          <Upload className="size-4" aria-hidden /> {t("Upload CSV")}
          <input
            type="file"
            accept=".csv,text/csv,.txt"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setCsv(await f.text());
            }}
          />
        </label>
        <Button variant="ghost" size="sm" onClick={() => setCsv(SAMPLE)}>
          {t("Use an example")}
        </Button>
      </div>
      <textarea
        value={csv}
        onChange={(e) => {
          setCsv(e.target.value);
          setPreview(null);
        }}
        dir="ltr"
        className="field min-h-44 font-mono text-xs"
        aria-label={t("People as CSV")}
        placeholder="name,email,title,team,office"
      />
      {preview ? (
        <div className="bg-surface-2 rounded-[10px] p-3 text-sm">
          <p className="font-medium">{t("{n} people ready to import.", { n: preview.added.length })}</p>
          {preview.skipped.length ? (
            <ul className="text-rose mt-2 list-disc ps-5 text-xs">
              {preview.skipped.slice(0, 10).map((s) => (
                <li key={s.line}>{t("Row {line}: {reason}", { line: s.line, reason: s.reason })}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={pending || !csv.trim()} onClick={() => run(true)}>
          {t("Check")}
        </Button>
        <Button variant="accent" disabled={pending || !preview?.added.length} onClick={() => run(false)}>
          {t("Import {n} people", { n: preview?.added.length ?? 0 })}
        </Button>
      </div>
    </div>
  );
}
