"use client";

import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, X, Inbox, AlertTriangle } from "lucide-react";
import { approveAll, decide } from "@/app/actions/workday";
import { AnimatedItem, AnimatedList, Avatar, Button, EmptyState, Segmented } from "@/components/ui";
import { useFmt, useT } from "@/lib/i18n/client";
import type { ApprovalKind } from "@/app/actions/workday";

export type ApprovalRow = {
  id: string;
  kind: ApprovalKind;
  name: string;
  hue: number;
  title: string;
  place: string | null;
  mine: boolean;
  headline: string;
  detail: string;
  reason: string;
  createdAt: string;
  context: string[];
  warn: boolean;
};

type Tab = ApprovalKind;

function Row({ row, onDone }: { row: ApprovalRow; onDone: (id: string) => void }) {
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const t = useT();
  const fmt = useFmt();

  // Stamp first (a check draws itself, or a cross), then the row folds away while the save runs.
  const [stamp, setStamp] = useState<"approved" | "rejected" | null>(null);
  const act = (decision: "approved" | "rejected") => {
    setStamp(decision);
    start(async () => {
      const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
      await new Promise((ok) => setTimeout(ok, still ? 0 : 520));
      onDone(row.id);
      const r = await decide(row.kind, { id: row.id, decision, note: note || undefined });
      if (r.ok) toast.success(r.message);
      else {
        setStamp(null);
        toast.error(r.error);
      }
    });
  };

  return (
    <AnimatedItem className="border-line relative border-b last:border-b-0">
      {stamp ? (
        <div
          className={`stamp absolute inset-0 z-10 grid place-items-center ${stamp === "approved" ? "bg-teal-soft/90 text-teal" : "bg-rose-soft/90 text-rose"}`}
          role="status"
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <svg
              viewBox="0 0 24 24"
              className="size-7"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <circle cx="12" cy="12" r="10" className="stamp-ring" />
              {stamp === "approved" ? <path d="M7 12.5l3.2 3.2L17 9" className="stamp-mark" /> : <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" className="stamp-mark" />}
            </svg>
            {stamp === "approved" ? t("Approved") : t("Declined")}
          </span>
        </div>
      ) : null}
      <div className="grid gap-4 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
        <div className="flex min-w-0 gap-3">
          <Avatar name={row.name} hue={row.hue} size={38} />
          <div className="min-w-0">
            <p className="text-sm">
              <span className="font-semibold">{row.name}</span>{" "}
              <span className="text-ink-3">
                {row.title}
                {row.place ? ` · ${row.place}` : ""}
              </span>
            </p>
            <p className="font-display mt-0.5 text-[1.05rem] font-semibold">{row.headline}</p>
            <p className="text-ink-2 text-sm">{row.detail}</p>
            <p className="mt-2 max-w-[60ch] text-sm">&ldquo;{row.reason}&rdquo;</p>
            {row.context.length ? (
              <ul className="text-ink-2 mt-2 space-y-0.5 text-sm">
                {row.context.map((c, i) => (
                  <li key={i} className={row.warn && i === row.context.length - 1 ? "text-marigold-ink flex items-center gap-1.5" : ""}>
                    {row.warn && i === row.context.length - 1 ? <AlertTriangle className="size-3.5" aria-hidden /> : null}
                    {c}
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="text-ink-3 mt-2 text-xs">{t("Requested {when}", { when: fmt.timeAgo(row.createdAt) })}</p>
          </div>
        </div>
        <div className="flex flex-col gap-2 md:w-56">
          {declining ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act("rejected");
              }}
              className="space-y-2"
            >
              <label className="sr-only" htmlFor={`note-${row.id}`}>
                {t("Reason for declining")}
              </label>
              <textarea
                id={`note-${row.id}`}
                autoFocus
                className="field min-h-20 text-sm"
                placeholder={t("Tell them why, or suggest other dates")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="flex gap-2">
                <Button type="submit" variant="danger" size="sm" className="flex-1" disabled={pending}>
                  {t("Decline")}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setDeclining(false)}>
                  {t("Back")}
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex gap-2 md:flex-col">
              <Button variant="approve" className="flex-1 md:w-full md:flex-none" onClick={() => act("approved")} disabled={pending}>
                <Check aria-hidden /> {t("Approve")}
              </Button>
              <Button variant="outline" className="flex-1 md:w-full md:flex-none" onClick={() => setDeclining(true)} disabled={pending}>
                <X aria-hidden /> {t("Decline")}
              </Button>
            </div>
          )}
        </div>
      </div>
    </AnimatedItem>
  );
}

export function ApprovalsBoard({
  leave,
  regularizations,
  expenses,
  swaps,
  peopleTeam,
}: {
  leave: ApprovalRow[];
  regularizations: ApprovalRow[];
  expenses: ApprovalRow[];
  swaps: ApprovalRow[];
  peopleTeam: boolean;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>(
    leave.length ? "leave" : regularizations.length ? "regularization" : expenses.length ? "expense" : swaps.length ? "swap" : "leave",
  );
  const [hidden, hide] = useOptimistic<string[], string>([], (s, id) => [...s, id]);
  const [, start] = useTransition();
  const all = { leave, regularization: regularizations, expense: expenses, swap: swaps };
  const rows = all[tab].filter((r) => !hidden.includes(r.id));
  const mine = rows.filter((r) => r.mine);
  const others = rows.filter((r) => !r.mine);
  const count = (k: Tab) => all[k].filter((r) => !hidden.includes(r.id)).length;

  const bulk = () =>
    start(async () => {
      const ids = (mine.length ? mine : rows).map((r) => r.id);
      ids.forEach(hide);
      const r = await approveAll(tab, ids);
      r.ok ? toast.success(r.message) : toast.error(r.error);
    });

  const section = (title: string | null, list: ApprovalRow[]) =>
    list.length ? (
      <section className="panel overflow-hidden">
        {title ? <h2 className="border-line font-display border-b px-5 py-3 font-semibold">{title}</h2> : null}
        <AnimatedList>
          {list.map((r) => (
            <Row key={r.id} row={r} onDone={(id) => start(() => hide(id))} />
          ))}
        </AnimatedList>
      </section>
    ) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label={t("Request type")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "leave", label: t("Time off"), count: count("leave") },
            { value: "regularization", label: t("Attendance"), count: count("regularization") },
            { value: "swap", label: t("Shift swaps"), count: count("swap") },
            { value: "expense", label: t("Expenses"), count: count("expense") },
          ]}
        />
        {rows.length > 1 ? (
          <Button variant="outline" size="sm" onClick={bulk}>
            <Check aria-hidden /> {mine.length && peopleTeam ? t("Approve all from your team") : t("Approve all")} ({(mine.length ? mine : rows).length})
          </Button>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <div className="panel">
          <EmptyState icon={<Inbox />} title={t("Nothing waiting here")}>
            {t("New requests from your team show up here and in your notifications.")}
          </EmptyState>
        </div>
      ) : peopleTeam ? (
        <>
          {section(t("Your team"), mine)}
          {section(t("Everyone else"), others)}
        </>
      ) : (
        section(null, rows)
      )}
    </div>
  );
}
