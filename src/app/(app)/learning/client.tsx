"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, BellRing, CircleCheck, ExternalLink, Plus } from "lucide-react";
import { archiveCourse, completeCourse, createCourse, remindOverdue, startCourse } from "@/app/actions/learning";
import { FormDialog } from "@/components/form-dialog";
import { Button, Field, SubmitButton } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return {
    pending,
    go: (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
      start(async () => {
        const r = await fn();
        if (!r.ok) toast.error(r.error);
        else if (r.message) toast.success(r.message);
        router.refresh();
      }),
  };
}

export function NewCourse({ departments, offices }: { departments: { id: string; name: string }[]; offices: { id: string; name: string }[] }) {
  const t = useT();
  const [scope, setScope] = useState<"all" | "pick">("all");
  const [dep, setDep] = useState<string[]>([]);
  const [off, setOff] = useState<string[]>([]);
  const aud = scope === "all" ? { all: true } : { departments: dep, offices: off };
  const chip = (on: boolean) => cn("rounded-full border px-3 py-1 text-xs", on ? "border-ink bg-ink text-paper" : "border-line hover:border-ink-3");
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  return (
    <FormDialog
      openParam="new"
      side="right"
      title={t("New course")}
      description={t("Link to the material (video, slides, policy) and say who should take it by when.")}
      action={createCourse}
      trigger={
        <Button variant="accent">
          <Plus aria-hidden /> {t("New course")}
        </Button>
      }
    >
      {() => (
        <>
          <input type="hidden" name="audience" value={JSON.stringify(aud)} />
          <Field label={t("Title")} htmlFor="c-title">
            <input
              id="c-title"
              name="title"
              className="field"
              required
              minLength={3}
              maxLength={120}
              placeholder={t("e.g. Prevention of sexual harassment (POSH)")}
            />
          </Field>
          <Field label={t("What it covers")} htmlFor="c-desc">
            <textarea id="c-desc" name="description" className="field min-h-20" maxLength={2000} />
          </Field>
          <Field label={t("Link to the material")} htmlFor="c-url" hint={t("https only. Leave blank for in-person sessions.")}>
            <input id="c-url" name="url" type="url" className="field" maxLength={500} placeholder="https://" />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label={t("Minutes")} htmlFor="c-min">
              <input id="c-min" name="minutes" type="number" min="1" max="600" className="field" defaultValue={30} required />
            </Field>
            <Field label={t("Due in (days)")} htmlFor="c-due">
              <input id="c-due" name="dueDays" type="number" min="1" max="365" className="field" defaultValue={14} required />
            </Field>
            <Field label={t("Renew (months)")} htmlFor="c-renew" hint={t("0 = once")}>
              <input id="c-renew" name="renewMonths" type="number" min="0" max="60" className="field" defaultValue={0} required />
            </Field>
          </div>
          <fieldset className="space-y-2">
            <legend className="label">{t("Who takes it")}</legend>
            <div className="flex gap-2">
              <button type="button" className={chip(scope === "all")} aria-pressed={scope === "all"} onClick={() => setScope("all")}>
                {t("Everyone")}
              </button>
              <button type="button" className={chip(scope === "pick")} aria-pressed={scope === "pick"} onClick={() => setScope("pick")}>
                {t("Some teams or offices")}
              </button>
            </div>
            {scope === "pick" ? (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {departments.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className={chip(dep.includes(d.id))}
                      aria-pressed={dep.includes(d.id)}
                      onClick={() => toggle(dep, setDep, d.id)}
                    >
                      {d.name}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {offices.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      className={chip(off.includes(o.id))}
                      aria-pressed={off.includes(o.id)}
                      onClick={() => toggle(off, setOff, o.id)}
                    >
                      {o.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </fieldset>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="mandatory" defaultChecked className="size-4 accent-[var(--ink)]" /> {t("Required (shows in compliance reports)")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="autoAssign" defaultChecked className="size-4 accent-[var(--ink)]" /> {t("Also give it to people who join later")}
          </label>
          <div className="flex justify-end">
            <SubmitButton variant="accent" pendingLabel={t("Creating")}>
              {t("Create and assign")}
            </SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function TakeCourse({ courseId, url, done }: { courseId: string; url: string | null; done: boolean }) {
  const t = useT();
  const { go, pending } = useAct();
  const [finishing, setFinishing] = useState(false);
  const [note, setNote] = useState("");
  if (done)
    return (
      <p className="text-teal flex items-center gap-1.5 text-sm font-medium">
        <CircleCheck className="size-4" aria-hidden /> {t("Completed")}
      </p>
    );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {url ? (
          <Button asChild variant="outline">
            <a href={url} target="_blank" rel="noopener noreferrer" onClick={() => void startCourse(courseId)}>
              <ExternalLink aria-hidden /> {t("Open material")}
            </a>
          </Button>
        ) : null}
        {!finishing ? (
          <Button variant="accent" onClick={() => setFinishing(true)}>
            <CircleCheck aria-hidden /> {t("I've completed this")}
          </Button>
        ) : null}
      </div>
      {finishing ? (
        <div className="space-y-2">
          <Field label={t("One thing you'll use from it (optional)")} htmlFor={`r-${courseId}`}>
            <textarea id={`r-${courseId}`} className="field min-h-16" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Button variant="accent" disabled={pending} onClick={() => go(() => completeCourse(courseId, note))}>
            {t("Mark complete")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function CourseAdmin({ courseId, overdue }: { courseId: string; overdue: number }) {
  const t = useT();
  const { go, pending } = useAct();
  return (
    <div className="flex flex-wrap gap-2">
      {overdue ? (
        <Button variant="outline" size="sm" disabled={pending} onClick={() => go(() => remindOverdue(courseId))}>
          <BellRing aria-hidden /> {t("Remind {n} overdue", { n: overdue })}
        </Button>
      ) : null}
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => {
          if (window.confirm(t("Archive this course? People won't be assigned it any more; completions are kept."))) go(() => archiveCourse(courseId));
        }}
      >
        <Archive aria-hidden /> {t("Archive")}
      </Button>
    </div>
  );
}
