"use client";

import Link from "@/components/link";
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import * as Popover from "@radix-ui/react-popover";
import { CalendarClock, ChevronLeft, ChevronRight, Copy, Pencil, Plus, Repeat2, Send, Trash2 } from "lucide-react";
import { archiveShift, cancelSwap, copyWeek, publishWeek, requestSwap, respondSwap, saveShift, setRoster } from "@/app/actions/shifts";
import { FormDialog } from "@/components/form-dialog";
import { Avatar, Button, EmptyState, Field, Panel, Pill, StatusPill, SubmitButton } from "@/components/ui";
import { addDays, cn } from "@/lib/utils";
import { useFmt, useT } from "@/lib/i18n/client";

type Shift = { id: string; name: string; code: string; start: string; end: string; hue: number; hours: number };
type Entry = { employeeId: string; date: string; shiftId: string | null; published: boolean };

const chip = (hue: number) => ({ background: `oklch(0.93 0.05 ${hue})`, color: `oklch(0.33 0.09 ${hue})` });

/* ---------------- Roster planner ---------------- */

export function RosterPlanner({
  weekStart,
  days,
  today,
  team,
  teams,
  people,
  entries,
  leave,
  shifts,
}: {
  weekStart: string;
  days: string[];
  today: string;
  team: string;
  teams: { id: string; name: string }[];
  people: { id: string; name: string; hue: number; title: string; city: string }[];
  entries: Entry[];
  leave: { employeeId: string; start: string; end: string }[];
  shifts: Shift[];
}) {
  const t = useT();
  const fmt = useFmt();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [optimistic, apply] = useOptimistic(entries, (state: Entry[], change: Entry | { employeeId: string; date: string; clear: true }) => {
    const rest = state.filter((e) => !(e.employeeId === change.employeeId && e.date === change.date));
    return "clear" in change ? rest : [...rest, change];
  });
  const byShift = new Map(shifts.map((s) => [s.id, s]));
  const cell = (pid: string, d: string) => optimistic.find((e) => e.employeeId === pid && e.date === d);
  const onLeave = (pid: string, d: string) => leave.some((l) => l.employeeId === pid && l.start <= d && l.end >= d);
  const drafts = optimistic.filter((e) => !e.published).length;
  const ids = people.map((p) => p.id);
  const q = (w: string) => `?view=roster&week=${w}${team ? `&team=${team}` : ""}`;

  const set = (pid: string, d: string, shiftId: string | null | "clear") =>
    start(async () => {
      apply(shiftId === "clear" ? { employeeId: pid, date: d, clear: true } : { employeeId: pid, date: d, shiftId, published: false });
      const r = await setRoster(pid, d, shiftId);
      if (!r.ok) toast.error(r.error);
    });

  return (
    <Panel
      title={t("Week of {date}", { date: fmt.date(weekStart, { day: "numeric", month: "long", year: "numeric" }) })}
      bodyClassName="p-0"
      action={
        <div className="flex flex-wrap items-center gap-1">
          {teams.length ? (
            <select
              aria-label={t("Team")}
              className="field h-9 w-auto py-1 text-sm"
              value={team}
              onChange={(e) => router.push(`?view=roster&week=${weekStart}&team=${e.target.value}`)}
            >
              {teams.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          ) : null}
          <Button asChild variant="ghost" size="icon" aria-label={t("Previous week")}>
            <Link href={q(addDays(weekStart, -7))}>
              <ChevronLeft className="rtl:-scale-x-100" />
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href={q(today)}>{t("This week")}</Link>
          </Button>
          <Button asChild variant="ghost" size="icon" aria-label={t("Next week")}>
            <Link href={q(addDays(weekStart, 7))}>
              <ChevronRight className="rtl:-scale-x-100" />
            </Link>
          </Button>
        </div>
      }
    >
      {people.length === 0 ? (
        <EmptyState icon={<CalendarClock />} title={t("No one to plan here")}>
          {t("Pick a team, or add people who report to you.")}
        </EmptyState>
      ) : shifts.length === 0 ? (
        <EmptyState icon={<CalendarClock />} title={t("Add a shift first")}>
          {t("Create shift templates below, like Morning 06:00–14:00, then plan the week.")}
        </EmptyState>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] table-fixed border-collapse text-sm">
              <thead>
                <tr className="border-line border-b">
                  <th className="text-ink-3 bg-surface sticky start-0 z-10 w-52 px-4 py-2 text-start font-medium">{t("Person")}</th>
                  {days.map((d) => (
                    <th key={d} className={cn("px-1.5 py-2 text-center font-medium", d === today ? "text-marigold-ink" : "text-ink-3")}>
                      <span className="block text-xs">{fmt.date(d, { weekday: "short" })}</span>
                      <span className="tabular">{Number(d.slice(8))}</span>
                    </th>
                  ))}
                  <th className="text-ink-3 w-20 px-3 py-2 text-end font-medium">{t("Hours")}</th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {people.map((p) => {
                  const hours = days.reduce((a, d) => a + (byShift.get(cell(p.id, d)?.shiftId ?? "")?.hours ?? 0), 0);
                  return (
                    <tr key={p.id}>
                      <td className="bg-surface sticky start-0 z-10 px-4 py-2">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={p.name} hue={p.hue} size={28} />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{p.name}</p>
                            <p className="text-ink-3 truncate text-xs">{p.city}</p>
                          </div>
                        </div>
                      </td>
                      {days.map((d) => {
                        const e = cell(p.id, d);
                        const s = e?.shiftId ? byShift.get(e.shiftId) : null;
                        const away = onLeave(p.id, d);
                        return (
                          <td key={d} className="px-1 py-1.5 text-center">
                            <Popover.Root>
                              <Popover.Trigger
                                aria-label={`${p.name}, ${fmt.date(d, { weekday: "long", day: "numeric", month: "short" })}: ${s ? `${t(s.name)} ${s.start}–${s.end}` : e ? t("Day off") : t("Not planned")}`}
                                className={cn(
                                  "hover:border-ink/40 relative grid h-11 w-full place-items-center rounded-[8px] border text-xs font-semibold transition-colors",
                                  e && !e.published ? "border-ink/40 border-dashed" : "border-transparent",
                                  !e && "border-line text-ink-3 border-dashed font-normal",
                                  e && !s && "bg-surface-2 text-ink-3",
                                )}
                                style={s ? chip(s.hue) : undefined}
                              >
                                {s ? (
                                  <span className="leading-tight">
                                    {s.code}
                                    <span className="block text-[0.65rem] font-normal opacity-80">{s.start}</span>
                                  </span>
                                ) : e ? (
                                  t("Off")
                                ) : (
                                  "+"
                                )}
                                {away ? <span className="bg-teal absolute end-0 -top-1 size-2 rounded-full" title={t("Leave")} /> : null}
                              </Popover.Trigger>
                              <Popover.Portal>
                                <Popover.Content
                                  sideOffset={6}
                                  className="border-line bg-surface z-50 w-52 rounded-[10px] border p-1 text-sm shadow-[var(--shadow)]"
                                >
                                  {away ? <p className="text-teal px-2.5 py-1.5 text-xs">{t("On approved leave this day")}</p> : null}
                                  {shifts.map((x) => (
                                    <Popover.Close asChild key={x.id}>
                                      <button
                                        className="hover:bg-surface-2 flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-start"
                                        onClick={() => set(p.id, d, x.id)}
                                      >
                                        <span className="grid size-6 place-items-center rounded text-[0.7rem] font-semibold" style={chip(x.hue)}>
                                          {x.code}
                                        </span>
                                        <span className="flex-1">{t(x.name)}</span>
                                        <span className="text-ink-3 tabular text-xs">
                                          {x.start}–{x.end}
                                        </span>
                                      </button>
                                    </Popover.Close>
                                  ))}
                                  <Popover.Close asChild>
                                    <button className="hover:bg-surface-2 w-full rounded-md px-2.5 py-1.5 text-start" onClick={() => set(p.id, d, null)}>
                                      {t("Day off")}
                                    </button>
                                  </Popover.Close>
                                  {e ? (
                                    <Popover.Close asChild>
                                      <button
                                        className="hover:bg-surface-2 text-ink-3 w-full rounded-md px-2.5 py-1.5 text-start"
                                        onClick={() => set(p.id, d, "clear")}
                                      >
                                        {t("Clear")}
                                      </button>
                                    </Popover.Close>
                                  ) : null}
                                </Popover.Content>
                              </Popover.Portal>
                            </Popover.Root>
                          </td>
                        );
                      })}
                      <td className={cn("tabular px-3 py-2 text-end", hours > 48 ? "text-rose font-semibold" : "text-ink-2")}>
                        {hours ? hours.toFixed(1) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-line bg-surface-2/50 border-t">
                  <td className="bg-surface-2/50 sticky start-0 px-4 py-2 text-xs font-medium">{t("Cover")}</td>
                  {days.map((d) => (
                    <td key={d} className="px-1 py-2 text-center">
                      <div className="flex flex-wrap justify-center gap-0.5">
                        {shifts.map((s) => {
                          const n = optimistic.filter((e) => e.date === d && e.shiftId === s.id).length;
                          return n ? (
                            <span key={s.id} className="rounded px-1 text-[0.65rem] font-semibold" style={chip(s.hue)} title={`${t(s.name)}: ${n}`}>
                              {s.code}
                              {n}
                            </span>
                          ) : null;
                        })}
                      </div>
                    </td>
                  ))}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="border-line flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3">
            <p className="text-ink-3 text-xs">
              {drafts
                ? t("{n} draft change(s). Dashed cells aren't visible to people until you publish.", { n: drafts })
                : t("Everything this week is published.")}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await copyWeek(weekStart, ids);
                    r.ok ? toast.success(r.message) : toast.error(r.error);
                  })
                }
              >
                <Copy aria-hidden /> {t("Copy to next week")}
              </Button>
              <Button
                variant="accent"
                size="sm"
                disabled={pending || !drafts}
                onClick={() =>
                  start(async () => {
                    const r = await publishWeek(weekStart, ids);
                    r.ok ? toast.success(r.message) : toast.error(r.error);
                  })
                }
              >
                <Send aria-hidden /> {t("Publish week")}
              </Button>
            </div>
          </div>
        </>
      )}
    </Panel>
  );
}

/* ---------------- Shift templates ---------------- */

export function ShiftTemplates({
  shifts,
  offices,
}: {
  shifts: { id: string; name: string; code: string; start: string; end: string; breakMinutes: number; hue: number; officeId: string | null }[];
  offices: { id: string; name: string }[];
}) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <Panel title={t("Shift templates")} bodyClassName="p-0" action={<ShiftForm offices={offices} />}>
      <ul className="divide-line divide-y">
        {shifts.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
            <span className="grid size-8 place-items-center rounded-md text-xs font-semibold" style={chip(s.hue)}>
              {s.code}
            </span>
            <span className="flex-1">
              <span className="font-medium">{t(s.name)}</span>
              <span className="text-ink-3 block text-xs">
                {s.start}–{s.end} · {t("{n} min break", { n: s.breakMinutes })}
                {s.officeId ? ` · ${offices.find((o) => o.id === s.officeId)?.name ?? ""}` : ""}
              </span>
            </span>
            <ShiftForm offices={offices} shift={s} />
            <Button
              variant="ghost"
              size="sm"
              aria-label={t("Archive")}
              disabled={pending}
              onClick={() =>
                confirm(t("Archive this shift? Past rosters keep it.")) &&
                start(async () => {
                  const r = await archiveShift(s.id);
                  r.ok ? toast.success(r.message) : toast.error(r.error);
                })
              }
            >
              <Trash2 className="text-rose" aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ShiftForm({
  offices,
  shift,
}: {
  offices: { id: string; name: string }[];
  shift?: { id: string; name: string; code: string; start: string; end: string; breakMinutes: number; hue: number; officeId: string | null };
}) {
  const t = useT();
  return (
    <FormDialog
      title={shift ? t("Edit shift") : t("Add a shift")}
      description={t("Ends before it starts? It runs overnight into the next day.")}
      action={saveShift}
      trigger={
        shift ? (
          <Button variant="ghost" size="sm" aria-label={t("Edit")}>
            <Pencil aria-hidden />
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus aria-hidden /> {t("Add shift")}
          </Button>
        )
      }
    >
      {() => (
        <>
          {shift ? <input type="hidden" name="id" value={shift.id} /> : null}
          <div className="grid grid-cols-[1fr_5rem] gap-3">
            <Field label={t("Name")} htmlFor="sname">
              <input id="sname" name="name" className="field" defaultValue={shift?.name} required placeholder={t("e.g. Morning")} />
            </Field>
            <Field label={t("Code")} htmlFor="scode">
              <input id="scode" name="code" className="field uppercase" maxLength={3} defaultValue={shift?.code} required />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label={t("Starts")} htmlFor="sstart">
              <input id="sstart" name="start" type="time" className="field" defaultValue={shift?.start ?? "09:00"} required />
            </Field>
            <Field label={t("Ends")} htmlFor="send">
              <input id="send" name="end" type="time" className="field" defaultValue={shift?.end ?? "17:00"} required />
            </Field>
            <Field label={t("Break (min)")} htmlFor="sbreak">
              <input id="sbreak" name="breakMinutes" type="number" min={0} max={240} className="field" defaultValue={shift?.breakMinutes ?? 30} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Office")} htmlFor="soffice">
              <select id="soffice" name="officeId" className="field" defaultValue={shift?.officeId ?? ""}>
                <option value="">{t("Any office")}</option>
                {offices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Colour")} htmlFor="shue">
              <input id="shue" name="hue" type="range" min={0} max={359} defaultValue={shift?.hue ?? 210} className="mt-3 w-full" />
            </Field>
          </div>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Saving")}>{t("Save shift")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

/* ---------------- My shifts ---------------- */

export function MyShifts({
  today,
  days,
  incoming,
  outgoing,
}: {
  today: string;
  days: {
    date: string;
    shift: { id: string; name: string; start: string; end: string; hue: number; code: string } | null;
    note: string | null;
    peers: { id: string; name: string; shift: string }[];
  }[];
  incoming: { id: string; date: string; name: string; hue: number; reason: string; accepted: boolean }[];
  outgoing: { id: string; date: string; name: string; status: string; accepted: boolean }[];
}) {
  const t = useT();
  const fmt = useFmt();
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      r.ok ? toast.success(r.message ?? t("Done.")) : toast.error(r.error ?? "");
    });

  return (
    <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
      <Panel title={t("Your next three weeks")} bodyClassName="p-0">
        {days.length ? (
          <ul className="divide-line divide-y">
            {days.map((d) => (
              <li key={d.date} className={cn("flex flex-wrap items-center gap-3 px-5 py-3", d.date === today && "bg-marigold-soft/30")}>
                <span className="tabular border-line bg-surface w-12 shrink-0 rounded-lg border py-1 text-center leading-none">
                  <span className="text-ink-3 block text-[0.62rem] uppercase">{fmt.date(d.date, { weekday: "short" })}</span>
                  <span className="font-display block text-base font-semibold">{Number(d.date.slice(8))}</span>
                </span>
                {d.shift ? (
                  <span className="grid size-9 shrink-0 place-items-center rounded-md text-xs font-semibold" style={chip(d.shift.hue)}>
                    {d.shift.code}
                  </span>
                ) : null}
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {d.shift ? `${t(d.shift.name)} · ${d.shift.start}–${d.shift.end}` : t("Day off")}
                    {d.date === today ? <span className="text-marigold-ink ms-2 text-xs">{t("Today")}</span> : null}
                  </p>
                  {d.note ? <p className="text-ink-3 text-xs">{t(d.note)}</p> : null}
                </div>
                {d.shift && d.peers.length ? (
                  <SwapDialog date={d.date} label={fmt.date(d.date, { weekday: "long", day: "numeric", month: "long" })} peers={d.peers} />
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<CalendarClock />} title={t("No published shifts")}>
            {t("When your manager publishes a roster, your shifts show up here.")}
          </EmptyState>
        )}
      </Panel>
      <div className="space-y-6">
        <Panel title={t("Swap requests for you")} bodyClassName="p-0">
          {incoming.length ? (
            <ul className="divide-line divide-y">
              {incoming.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <Avatar name={s.name} hue={s.hue} size={30} />
                  <div className="min-w-0 flex-1">
                    <p>
                      <span className="font-medium">{s.name}</span> · {fmt.date(s.date, { weekday: "short", day: "numeric", month: "short" })}
                    </p>
                    <p className="text-ink-2">&ldquo;{s.reason}&rdquo;</p>
                  </div>
                  {s.accepted ? (
                    <Pill t="info">{t("Waiting for manager")}</Pill>
                  ) : (
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="approve" disabled={pending} onClick={() => act(() => respondSwap(s.id, true))}>
                        {t("Accept")}
                      </Button>
                      <Button size="sm" variant="outline" disabled={pending} onClick={() => act(() => respondSwap(s.id, false))}>
                        {t("Decline")}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-2 px-5 py-5 text-sm">{t("No one has asked to swap with you.")}</p>
          )}
        </Panel>
        <Panel title={t("Your swap requests")} bodyClassName="p-0">
          {outgoing.length ? (
            <ul className="divide-line divide-y">
              {outgoing.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <Repeat2 className="text-ink-3 size-4" aria-hidden />
                  <span className="flex-1">
                    {t("With {name}", { name: s.name })} · {fmt.date(s.date, { day: "numeric", month: "short" })}
                    {s.status === "pending" ? (
                      <span className="text-ink-3 block text-xs">{s.accepted ? t("Agreed, waiting for manager") : t("Waiting for them to agree")}</span>
                    ) : null}
                  </span>
                  <StatusPill status={s.status} />
                  {s.status === "pending" ? (
                    <button className="text-ink-3 hover:text-rose text-xs hover:underline" disabled={pending} onClick={() => act(() => cancelSwap(s.id))}>
                      {t("Cancel")}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-2 px-5 py-5 text-sm">{t("Need a different shift? Use Swap next to a day.")}</p>
          )}
        </Panel>
      </div>
    </div>
  );
}

function SwapDialog({ date, label, peers }: { date: string; label: string; peers: { id: string; name: string; shift: string }[] }) {
  const t = useT();
  return (
    <FormDialog
      title={t("Swap {day}", { day: label })}
      description={t("Your colleague takes your shift and you take theirs. They agree first, then your manager approves.")}
      action={requestSwap}
      trigger={
        <Button variant="ghost" size="sm">
          <Repeat2 aria-hidden /> {t("Swap")}
        </Button>
      }
    >
      {() => (
        <>
          <input type="hidden" name="date" value={date} />
          <Field label={t("Swap with")} htmlFor={`with-${date}`}>
            <select id={`with-${date}`} name="withId" className="field" required>
              {peers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {t(p.shift)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Why?")} htmlFor={`why-${date}`}>
            <textarea id={`why-${date}`} name="reason" className="field min-h-16" required minLength={3} maxLength={300} />
          </Field>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Sending")}>{t("Ask to swap")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}
