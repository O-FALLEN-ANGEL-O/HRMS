"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, Plus, Send, Undo2, X } from "lucide-react";
import { approveAll, copyLastWeek, decideTimesheet, recallWeek, saveCell, saveProject, setProjectActive, submitWeek } from "@/app/actions/timesheets";
import { FormDialog } from "@/components/form-dialog";
import { Button, Field, SubmitButton } from "@/components/ui";
import { fmtMinutes, parseHours } from "@/lib/hours";
import { useFmt, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

type Project = { id: string; name: string; code: string; hue: number };
type Status = "draft" | "submitted" | "approved" | "rejected" | null;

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

export function WeekGrid({
  weekStart,
  days,
  today,
  projects,
  initial,
  status,
  clocked,
}: {
  weekStart: string;
  days: string[];
  today: string;
  projects: Project[];
  initial: Record<string, Record<string, number>>;
  status: Status;
  clocked: Record<string, number>;
}) {
  const t = useT();
  const fmt = useFmt();
  const { go, pending } = useAct();
  const [cells, setCells] = useState(initial);
  const [rows, setRows] = useState<string[]>(() => Object.keys(initial));
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [day, setDay] = useState(() => (days.includes(today) ? today : days[0]!));
  const locked = status === "submitted" || status === "approved";
  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const addable = projects.filter((p) => !rows.includes(p.id));
  const total = (pid?: string, d?: string) =>
    Object.entries(cells)
      .filter(([p]) => !pid || p === pid)
      .reduce((a, [, c]) => a + Object.entries(c).reduce((b, [dd, m]) => b + (!d || dd === d ? m : 0), 0), 0);

  const commit = async (pid: string, d: string) => {
    const key = `${pid}|${d}`;
    const raw = drafts[key];
    if (raw === undefined) return;
    const m = parseHours(raw);
    if (Number.isNaN(m)) {
      toast.error(t("Enter hours like 7.5 or 7:30."));
      return;
    }
    const before = cells[pid]?.[d] ?? 0;
    if ((m ?? 0) === before) return setDrafts(({ [key]: _, ...rest }) => rest);
    setCells((c) => ({ ...c, [pid]: { ...c[pid], [d]: m ?? 0 } }));
    setDrafts(({ [key]: _, ...rest }) => rest);
    const r = await saveCell(weekStart, pid, d, m);
    if (!r.ok) {
      toast.error(r.error);
      setCells((c) => ({ ...c, [pid]: { ...c[pid], [d]: before } }));
    }
  };

  const input = (pid: string, d: string, cls?: string) => {
    const key = `${pid}|${d}`;
    const p = byId.get(pid);
    return (
      <input
        inputMode="decimal"
        disabled={locked}
        aria-label={t("{project} on {day}", { project: p?.name ?? "", day: fmt.date(d, { weekday: "long", day: "numeric", month: "short" }) })}
        className={cn("field tabular w-full px-1 py-1 text-center", cls)}
        placeholder="–"
        value={drafts[key] ?? fmtMinutes(cells[pid]?.[d] ?? 0)}
        onChange={(e) => setDrafts((x) => ({ ...x, [key]: e.target.value }))}
        onBlur={() => commit(pid, d)}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    );
  };

  return (
    <div className="space-y-4">
      {/* Desktop: project × day grid */}
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[640px] table-fixed text-sm">
          <thead>
            <tr className="text-ink-3 text-xs">
              <th className="w-[30%] py-2 text-start font-medium">{t("Project")}</th>
              {days.map((d) => (
                <th key={d} className={cn("py-2 font-medium", d === today && "text-ink")}>
                  <span className="block uppercase">{fmt.date(d, { weekday: "short" })}</span>
                  {Number(d.slice(8))}
                </th>
              ))}
              <th className="w-14 py-2 text-end font-medium">{t("Total")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((pid) => {
              const p = byId.get(pid);
              return (
                <tr key={pid} className="border-line border-t">
                  <td className="py-2 pe-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: `oklch(0.65 0.13 ${p?.hue ?? 210})` }} aria-hidden />
                      <span className="font-medium">{p?.code}</span>
                      <span className="text-ink-2 min-w-0 truncate">{p?.name}</span>
                    </span>
                  </td>
                  {days.map((d) => (
                    <td key={d} className="px-0.5 py-1.5">
                      {input(pid, d)}
                    </td>
                  ))}
                  <td className="tabular py-2 text-end font-medium">{fmtMinutes(total(pid)) || "–"}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-line border-t">
              <td className="text-ink-2 py-2 text-xs">{t("Day total · clocked")}</td>
              {days.map((d) => {
                const logged = total(undefined, d);
                const c = clocked[d] ?? 0;
                return (
                  <td key={d} className="py-2 text-center text-xs">
                    <span className={cn("tabular block font-semibold", logged > 0 && c > 0 && Math.abs(logged - c) > 60 && "text-marigold-ink")}>
                      {fmtMinutes(logged) || "–"}
                    </span>
                    <span className="text-ink-3 tabular">{c ? fmtMinutes(c) : ""}</span>
                  </td>
                );
              })}
              <td className="font-display tabular py-2 text-end text-base font-semibold">{fmtMinutes(total()) || "0:00"}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Phone: one day at a time */}
      <div className="sm:hidden">
        <div className="grid grid-cols-7 gap-1" role="tablist">
          {days.map((d) => (
            <button
              key={d}
              role="tab"
              aria-selected={d === day}
              onClick={() => setDay(d)}
              className={cn(
                "rounded-lg py-1.5 text-center text-xs",
                d === day ? "bg-ink text-paper" : "bg-surface-2",
                d === today && d !== day && "ring-ink ring-1",
              )}
            >
              <span className="block">{fmt.date(d, { weekday: "narrow" })}</span>
              <span className="tabular font-semibold">{Number(d.slice(8))}</span>
              <span className="tabular block text-[0.65rem] opacity-70">{fmtMinutes(total(undefined, d)) || "·"}</span>
            </button>
          ))}
        </div>
        <ul className="mt-3 space-y-2">
          {rows.map((pid) => {
            const p = byId.get(pid);
            return (
              <li key={pid} className="flex items-center justify-between gap-3">
                <span className="min-w-0 text-sm">
                  <span className="font-medium">{p?.code}</span> <span className="text-ink-2">{p?.name}</span>
                </span>
                {input(pid, day, "w-20")}
              </li>
            );
          })}
        </ul>
        <p className="text-ink-3 mt-2 text-xs">
          {t("Clocked {time} this day", { time: fmtMinutes(clocked[day] ?? 0) || "0:00" })} · {t("week total {time}", { time: fmtMinutes(total()) || "0:00" })}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {!locked && addable.length ? (
          <label className="flex items-center gap-2 text-sm">
            <Plus className="text-ink-3 size-4" aria-hidden />
            <select
              className="field w-auto py-1.5"
              value=""
              aria-label={t("Add a project")}
              onChange={(e) => e.target.value && setRows((r) => [...r, e.target.value])}
            >
              <option value="">{t("Add a project")}</option>
              {addable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap gap-2">
          {!locked && total() === 0 ? (
            <Button variant="outline" disabled={pending} onClick={() => go(() => copyLastWeek(weekStart))}>
              <Copy aria-hidden /> {t("Copy last week")}
            </Button>
          ) : null}
          {status === "submitted" ? (
            <Button variant="outline" disabled={pending} onClick={() => go(() => recallWeek(weekStart))}>
              <Undo2 aria-hidden /> {t("Recall")}
            </Button>
          ) : null}
          {!locked ? (
            <Button variant="accent" disabled={pending || total() === 0} onClick={() => go(() => submitWeek(weekStart))}>
              <Send aria-hidden /> {t("Submit week")}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function ReviewRow({ id }: { id: string }) {
  const t = useT();
  const { go, pending } = useAct();
  const [no, setNo] = useState(false);
  const [note, setNote] = useState("");
  if (no)
    return (
      <div className="flex w-full gap-2">
        <input className="field flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("What needs fixing?")} aria-label={t("Reason")} />
        <Button size="sm" disabled={pending} onClick={() => go(() => decideTimesheet(id, "reject", note))}>
          {t("Send back")}
        </Button>
      </div>
    );
  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={pending} onClick={() => setNo(true)}>
        <X aria-hidden /> {t("Send back")}
      </Button>
      <Button variant="accent" size="sm" disabled={pending} onClick={() => go(() => decideTimesheet(id, "approve"))}>
        <Check aria-hidden /> {t("Approve")}
      </Button>
    </div>
  );
}

export function ApproveAll({ ids }: { ids: string[] }) {
  const t = useT();
  const { go, pending } = useAct();
  if (ids.length < 2) return null;
  return (
    <Button size="sm" variant="outline" disabled={pending} onClick={() => go(() => approveAll(ids))}>
      {t("Approve all {n}", { n: ids.length })}
    </Button>
  );
}

export function ProjectDialog({ project }: { project?: { id: string; name: string; code: string; client: string | null; billable: boolean } }) {
  const t = useT();
  return (
    <FormDialog
      title={project ? t("Edit {name}", { name: project.name }) : t("New project")}
      action={saveProject}
      trigger={
        project ? (
          <button type="button" className="text-ink-2 text-xs underline">
            {t("Edit")}
          </button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus aria-hidden /> {t("New project")}
          </Button>
        )
      }
    >
      {() => (
        <>
          {project ? <input type="hidden" name="id" value={project.id} /> : null}
          <div className="grid grid-cols-3 gap-3">
            <Field label={t("Code")} htmlFor="p-code">
              <input id="p-code" name="code" className="field uppercase" required maxLength={12} defaultValue={project?.code} placeholder="ACME" />
            </Field>
            <div className="col-span-2">
              <Field label={t("Name")} htmlFor="p-name">
                <input id="p-name" name="name" className="field" required maxLength={80} defaultValue={project?.name} />
              </Field>
            </div>
          </div>
          <Field label={t("Client (optional)")} htmlFor="p-client">
            <input id="p-client" name="client" className="field" maxLength={80} defaultValue={project?.client ?? ""} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="billable" defaultChecked={project?.billable ?? true} className="size-4 accent-[var(--ink)]" /> {t("Billable")}
          </label>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Saving")}>{t("Save project")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function ProjectToggle({ id, active }: { id: string; active: boolean }) {
  const t = useT();
  const { go, pending } = useAct();
  return (
    <button type="button" className="text-ink-3 hover:text-ink text-xs underline" disabled={pending} onClick={() => go(() => setProjectActive(id, !active))}>
      {active ? t("Close") : t("Reopen")}
    </button>
  );
}
