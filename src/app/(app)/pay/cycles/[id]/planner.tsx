"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Lock, Rocket, Undo2 } from "lucide-react";
import { releaseCycle, saveCycleEntry, setCycleStatus } from "@/app/actions/comp";
import { Avatar, Button } from "@/components/ui";
import { FLAG, plan, roundingStep, type Matrix, type PlanResult } from "@/lib/comp/engine";
import { useFmt, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { BandBar, FlagChips } from "../../client";

type Row = {
  id: string;
  name: string;
  hue: number;
  title: string;
  manager: string | null;
  pay: number;
  band: { id: string; name: string; level: string; min: number; mid: number; max: number } | null;
  rating: number | null;
  proposedPct: number | null;
  note: string | null;
};

export function Planner({
  cycle,
  rows,
  matrix,
  canRun,
  admin,
}: {
  cycle: { id: string; name: string; currency: string; budgetPct: number; status: "draft" | "open" | "released" };
  rows: Row[];
  matrix: Matrix;
  canRun: boolean;
  admin: boolean;
}) {
  const t = useT();
  const fmt = useFmt();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [pct, setPct] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.id, r.proposedPct === null ? "" : String(r.proposedPct)])),
  );
  const [res, setRes] = useState<PlanResult | null>(null);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const saved = useRef<Record<string, string>>({ ...pct });
  const editable = cycle.status === "open";

  // The Rust engine, in the browser: recompute the whole plan on every keystroke.
  useEffect(() => {
    let live = true;
    plan(
      rows.map((r) => ({
        pay: r.pay,
        min: r.band?.min,
        mid: r.band?.mid,
        max: r.band?.max,
        rating: r.rating,
        proposedPct: pct[r.id] === "" ? null : Number(pct[r.id]),
      })),
      matrix,
      roundingStep(cycle.currency),
    )
      .then((p) => live && setRes(p))
      .catch(() => live && toast.error(t("Couldn't load the pay calculator. Reload the page.")));
    return () => {
      live = false;
    };
  }, [rows, pct, matrix, cycle.currency, t]);

  const save = (id: string) => {
    const v = pct[id] ?? "";
    if (saved.current[id] === v) return;
    const n = v === "" ? null : Number(v);
    start(async () => {
      const r = await saveCycleEntry(cycle.id, id, n);
      if (!r.ok) toast.error(r.error);
      else saved.current[id] = v;
    });
  };

  const over = res ? res.spendPct > cycle.budgetPct + 0.005 : false;
  const used = res ? Math.min(100, (res.spendPct / Math.max(cycle.budgetPct, 0.01)) * 100) : 0;
  const order = useMemo(() => rows.map((r, i) => ({ r, i })), [rows]);
  const shown = order.filter(
    ({ i }) => !onlyFlagged || (res && res.rows[i]!.flags & (FLAG.aboveMax | FLAG.belowMin | FLAG.offGuideline | FLAG.inversion | FLAG.needsAdmin)),
  );

  const act = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else if (r.message) toast.success(r.message);
      router.refresh();
    });

  return (
    <div className="space-y-5">
      <section className="panel p-4 sm:p-5" aria-live="polite">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-ink-2 text-sm">{t("Budget used")}</p>
            <p className={cn("font-display tabular text-3xl font-semibold", over ? "text-rose" : "")}>
              {res ? `${res.spendPct.toFixed(2)}%` : "…"} <span className="text-ink-3 text-lg font-normal">/ {cycle.budgetPct}%</span>
            </p>
            <p className="text-ink-2 tabular text-sm">
              {res ? t("+{amount} a year across {n} people", { amount: fmt.money(res.totalNew - res.totalCurrent, cycle.currency), n: rows.length }) : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {res?.flagged ? (
              <button
                type="button"
                onClick={() => setOnlyFlagged((v) => !v)}
                aria-pressed={onlyFlagged}
                className={cn("rounded-full border px-3 py-1 text-xs font-medium", onlyFlagged ? "border-ink bg-ink text-paper" : "border-rose text-rose")}
              >
                {t("{n} to check", { n: res.flagged })}
              </button>
            ) : res ? (
              <span className="bg-teal-soft text-teal rounded-full px-3 py-1 text-xs font-medium">{t("No fairness flags")}</span>
            ) : null}
            {canRun && cycle.status === "draft" ? (
              <Button variant="accent" disabled={pending} onClick={() => act(() => setCycleStatus(cycle.id, "open"))}>
                <Rocket aria-hidden /> {t("Open for managers")}
              </Button>
            ) : null}
            {canRun && cycle.status === "open" ? (
              <>
                <Button variant="outline" disabled={pending} onClick={() => act(() => setCycleStatus(cycle.id, "draft"))}>
                  <Undo2 aria-hidden /> {t("Close")}
                </Button>
                <Button
                  variant="accent"
                  disabled={pending || (!!res && res.maxPct > 15 && !admin)}
                  onClick={() => {
                    if (
                      window.confirm(
                        t("Release {name}? Everyone's raise is applied on its date and letters go out privately. This can't be undone.", { name: cycle.name }),
                      )
                    )
                      act(() => releaseCycle(cycle.id));
                  }}
                >
                  <Lock aria-hidden /> {t("Release")}
                </Button>
              </>
            ) : null}
          </div>
        </div>
        <div
          className="bg-surface-2 mt-4 h-2.5 overflow-hidden rounded-full"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={cycle.budgetPct}
          aria-valuenow={res?.spendPct ?? 0}
          aria-label={t("Budget used")}
        >
          <div
            className={cn("h-full rounded-full transition-[width] duration-300", over ? "bg-rose" : used > 90 ? "bg-marigold" : "bg-teal")}
            style={{ width: `${used}%` }}
          />
        </div>
        {over ? <p className="text-rose mt-2 text-sm">{t("Over budget. Bring some raises down, or ask HR to raise the budget.")}</p> : null}
      </section>

      <ul className="space-y-3 sm:hidden">
        {shown.map(({ r, i }) => {
          const o = res?.rows[i];
          return (
            <li key={r.id} className="panel p-4">
              <div className="flex items-start gap-3">
                <Avatar name={r.name} hue={r.hue} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{r.name}</p>
                  <p className="text-ink-3 text-xs">{r.title}</p>
                </div>
                {r.rating ? (
                  <span className="bg-surface-2 tabular grid size-7 place-items-center rounded-full text-sm font-semibold" title={t("Rating")}>
                    {r.rating}
                  </span>
                ) : null}
              </div>
              {r.band && o ? (
                <div className="mt-3">
                  <BandBar pay={r.pay} next={o.newPay} band={r.band} />
                  <p className="text-ink-3 tabular text-xs">
                    {r.band.level} · {t("compa-ratio")} {o.compa.toFixed(2)} → {o.newCompa.toFixed(2)}
                  </p>
                </div>
              ) : null}
              <div className="mt-3 flex items-end justify-between gap-3">
                <label className="text-sm">
                  <span className="text-ink-2 block text-xs">{t("Raise % (guideline {n}%)", { n: o?.guidelinePct ?? "…" })}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min="0"
                    max="100"
                    disabled={!editable}
                    placeholder={o ? String(o.guidelinePct) : ""}
                    value={pct[r.id] ?? ""}
                    onChange={(e) => setPct((p) => ({ ...p, [r.id]: e.target.value }))}
                    onBlur={() => save(r.id)}
                    className="field tabular mt-1 w-24 text-end"
                  />
                </label>
                <p className="tabular text-end text-sm">
                  <span className="text-ink-3 block text-xs">{fmt.money(r.pay, cycle.currency)}</span>
                  <span className="font-semibold">{o ? fmt.money(o.newPay, cycle.currency) : ""}</span>
                </p>
              </div>
              {o ? (
                <div className="mt-2">
                  <FlagChips flags={o.flags} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <section className="panel hidden overflow-hidden sm:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="text-ink-3 border-line border-b text-xs">
                <th className="px-4 py-2.5 text-start font-medium">{t("Person")}</th>
                <th className="px-2 py-2.5 text-center font-medium">{t("Rating")}</th>
                <th className="px-2 py-2.5 text-start font-medium">{t("Band position")}</th>
                <th className="px-2 py-2.5 text-end font-medium">{t("Pay")}</th>
                <th className="px-2 py-2.5 text-end font-medium">{t("Guideline")}</th>
                <th className="px-2 py-2.5 text-end font-medium">{t("Raise %")}</th>
                <th className="px-4 py-2.5 text-end font-medium">{t("New pay")}</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {shown.map(({ r, i }) => {
                const o = res?.rows[i];
                return (
                  <tr key={r.id} className="align-top">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={r.name} hue={r.hue} size={28} />
                        <div className="min-w-0">
                          <p className="font-medium">{r.name}</p>
                          <p className="text-ink-3 text-xs">
                            {r.title}
                            {r.manager ? ` · ${r.manager}` : ""}
                          </p>
                          {o ? <FlagChips flags={o.flags} /> : null}
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-3 text-center">
                      {r.rating ? (
                        <span className="bg-surface-2 tabular inline-grid size-7 place-items-center rounded-full font-semibold">{r.rating}</span>
                      ) : (
                        <span className="text-ink-3">—</span>
                      )}
                    </td>
                    <td className="w-40 px-2 py-3">
                      {r.band && o ? (
                        <>
                          <BandBar pay={r.pay} next={o.newPay} band={r.band} />
                          <p className="text-ink-3 tabular text-xs">
                            {r.band.level} · {o.compa.toFixed(2)} → {o.newCompa.toFixed(2)}
                          </p>
                        </>
                      ) : (
                        <span className="text-ink-3 text-xs">{t("No band")}</span>
                      )}
                    </td>
                    <td className="tabular px-2 py-3 text-end whitespace-nowrap">{fmt.money(r.pay, cycle.currency)}</td>
                    <td className="tabular text-ink-2 px-2 py-3 text-end">{o ? `${o.guidelinePct}%` : ""}</td>
                    <td className="px-2 py-3 text-end">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.5"
                        min="0"
                        max="100"
                        disabled={!editable}
                        aria-label={t("Raise for {name}", { name: r.name })}
                        placeholder={o ? String(o.guidelinePct) : ""}
                        value={pct[r.id] ?? ""}
                        onChange={(e) => setPct((p) => ({ ...p, [r.id]: e.target.value }))}
                        onBlur={() => save(r.id)}
                        className="field tabular w-20 py-1 text-end"
                      />
                    </td>
                    <td className="tabular px-4 py-3 text-end font-medium whitespace-nowrap">{o ? fmt.money(o.newPay, cycle.currency) : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!rows.length ? <p className="text-ink-2 px-5 py-6 text-sm">{t("Nobody in this review that you can propose for.")}</p> : null}
      </section>
      <p className="text-ink-3 text-xs">
        {t("Blank means the guideline. Calculated by the HR+ pay engine (Rust, running in your browser); the server checks the same numbers on release.")}
      </p>
    </div>
  );
}
