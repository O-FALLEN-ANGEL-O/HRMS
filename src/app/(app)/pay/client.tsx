"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Check, Plus, TrendingUp, X } from "lucide-react";
import { cancelPayChange, createCycle, decidePayChange, deleteBand, proposePayChange, saveBand } from "@/app/actions/comp";
import { FormDialog } from "@/components/form-dialog";
import { Button, Field, SubmitButton } from "@/components/ui";
import { DEFAULT_MATRIX, FLAG, roundingStep, single } from "@/lib/comp/engine";
import { useFmt, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

type Band = { id: string; name: string; level: string; country: string; currency: string; min: number; mid: number; max: number };

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else if (r.message) toast.success(r.message);
      router.refresh();
    });
  return { pending, go };
}

/** Where pay sits in a band: a track from min to max, a tick at the midpoint, a dot for the person. */
export function BandBar({ pay, band, next, className }: { pay: number; band: { min: number; mid: number; max: number }; next?: number; className?: string }) {
  const lo = Math.min(band.min, pay, next ?? pay) * 0.97;
  const hi = Math.max(band.max, pay, next ?? pay) * 1.03;
  const at = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <div className={cn("relative h-5", className)} aria-hidden>
      <div className="bg-surface-2 absolute inset-x-0 top-2 h-1 rounded-full" />
      <div className="bg-teal-soft absolute top-1.5 h-2 rounded-full" style={{ left: at(band.min), width: `calc(${at(band.max)} - ${at(band.min)})` }} />
      <div className="bg-ink-3 absolute top-1 h-3 w-px" style={{ left: at(band.mid) }} />
      {next !== undefined ? (
        <div className="border-marigold bg-surface absolute top-0.5 size-4 -translate-x-1/2 rounded-full border-2" style={{ left: at(next) }} />
      ) : null}
      <div className="bg-ink absolute top-1 size-3 -translate-x-1/2 rounded-full" style={{ left: at(pay) }} />
    </div>
  );
}

export function FlagChips({ flags }: { flags: number }) {
  const t = useT();
  const list: [number, string, string][] = [
    [FLAG.aboveMax, t("Above band max"), "bg-rose-soft text-rose"],
    [FLAG.belowMin, t("Below band min"), "bg-rose-soft text-rose"],
    [FLAG.offGuideline, t("Off guideline"), "bg-marigold-soft text-marigold-ink"],
    [FLAG.inversion, t("Rating inversion"), "bg-rose-soft text-rose"],
    [FLAG.needsAdmin, t("Needs admin"), "bg-sky-soft text-sky"],
    [FLAG.unrated, t("No rating"), "bg-surface-2 text-ink-2"],
  ];
  const on = list.filter(([f]) => flags & f);
  if (!on.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {on.map(([f, label, cls]) => (
        <span key={f} className={cn("rounded-full px-2 py-0.5 text-[0.7rem] font-medium", cls)}>
          {label}
        </span>
      ))}
    </span>
  );
}

export function ProposeDialog({
  people,
  bands,
  today,
  preselect,
}: {
  people: { id: string; name: string; title: string; pay: number; currency: string; country: string; bandId: string | null }[];
  bands: Band[];
  today: string;
  preselect?: string;
}) {
  const t = useT();
  const fmt = useFmt();
  const [who, setWho] = useState(preselect ?? people[0]?.id ?? "");
  const [kind, setKind] = useState<"merit" | "promotion" | "adjustment" | "market">("merit");
  const [pct, setPct] = useState("8");
  const [bandId, setBandId] = useState<string>("");
  const p = people.find((x) => x.id === who);
  const myBands = bands.filter((b) => b.country === p?.country);
  const band = myBands.find((b) => b.id === (bandId || p?.bandId));
  const [preview, setPreview] = useState<{ newPay: number; compa: number; newCompa: number; flags: number } | null>(null);

  useEffect(() => {
    let live = true;
    const n = Number(pct);
    if (!p || !Number.isFinite(n) || n <= 0) return setPreview(null);
    single({ pay: p.pay, min: band?.min, mid: band?.mid, max: band?.max, proposedPct: n }, roundingStep(p.currency))
      .then((r) => live && setPreview(r))
      .catch(() => live && setPreview(null));
    return () => {
      live = false;
    };
  }, [p, band, pct]);

  if (!people.length) return null;
  return (
    <FormDialog
      openParam="propose"
      title={t("Propose a pay change")}
      description={t("It goes to the right approvers. The person isn't told until it's approved.")}
      action={proposePayChange}
      trigger={
        <Button variant="accent">
          <TrendingUp aria-hidden /> {t("Propose a raise")}
        </Button>
      }
    >
      {() => (
        <>
          <Field label={t("Person")} htmlFor="pc-who">
            <select id="pc-who" name="employeeId" className="field" value={who} onChange={(e) => setWho(e.target.value)}>
              {people.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}, {x.title}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Type")} htmlFor="pc-kind">
              <select id="pc-kind" name="kind" className="field" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                <option value="merit">{t("Merit raise")}</option>
                <option value="promotion">{t("Promotion")}</option>
                <option value="adjustment">{t("Adjustment")}</option>
                <option value="market">{t("Market correction")}</option>
              </select>
            </Field>
            <Field label={t("Raise (%)")} htmlFor="pc-pct">
              <input
                id="pc-pct"
                name="pct"
                type="number"
                step="0.1"
                min="0.1"
                max="100"
                className="field"
                value={pct}
                onChange={(e) => setPct(e.target.value)}
                required
              />
            </Field>
          </div>
          {kind === "promotion" ? (
            <Field label={t("New title")} htmlFor="pc-title">
              <input id="pc-title" name="newTitle" className="field" required maxLength={120} />
            </Field>
          ) : null}
          {myBands.length ? (
            <Field label={t("Pay band")} htmlFor="pc-band" hint={t("Leave as is unless the role moves to another band.")}>
              <select id="pc-band" name="newBandId" className="field" value={bandId} onChange={(e) => setBandId(e.target.value)}>
                <option value="">{t("Keep current band")}</option>
                {myBands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.level} · {b.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {p && preview ? (
            <div className="bg-surface-2 space-y-2 rounded-xl p-3 text-sm" aria-live="polite">
              <div className="flex justify-between">
                <span className="text-ink-2">{t("Annual pay")}</span>
                <span className="tabular font-medium">
                  {fmt.money(p.pay, p.currency)} → {fmt.money(preview.newPay, p.currency)}
                </span>
              </div>
              {band ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-ink-2">{t("Compa-ratio")}</span>
                    <span className="tabular font-medium">
                      {preview.compa.toFixed(2)} → {preview.newCompa.toFixed(2)}
                    </span>
                  </div>
                  <BandBar pay={p.pay} next={preview.newPay} band={band} />
                </>
              ) : null}
              <FlagChips flags={preview.flags & ~FLAG.unrated} />
            </div>
          ) : null}
          <Field label={t("Effective from")} htmlFor="pc-from">
            <input id="pc-from" name="effectiveFrom" type="date" className="field" required defaultValue={`${today.slice(0, 7)}-01`} />
          </Field>
          <Field label={t("Why")} htmlFor="pc-why">
            <textarea
              id="pc-why"
              name="reason"
              className="field min-h-20"
              required
              minLength={10}
              maxLength={1000}
              placeholder={t("What they did, and why now")}
            />
          </Field>
          <div className="flex justify-end">
            <SubmitButton variant="accent" pendingLabel={t("Sending")}>
              {t("Send for approval")}
            </SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function Decide({ id }: { id: string }) {
  const t = useT();
  const { go, pending } = useAct();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  if (rejecting)
    return (
      <div className="flex w-full flex-col gap-2 sm:flex-row">
        <input
          className="field flex-1"
          placeholder={t("Why not? The proposer will see this.")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-label={t("Reason")}
        />
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setRejecting(false)}>
            {t("Back")}
          </Button>
          <Button size="sm" disabled={pending} onClick={() => go(() => decidePayChange(id, "reject", note))}>
            {t("Reject")}
          </Button>
        </div>
      </div>
    );
  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={pending} onClick={() => setRejecting(true)}>
        <X aria-hidden /> {t("Reject")}
      </Button>
      <Button variant="accent" size="sm" disabled={pending} onClick={() => go(() => decidePayChange(id, "approve"))}>
        <Check aria-hidden /> {t("Approve")}
      </Button>
    </div>
  );
}

export function Withdraw({ id }: { id: string }) {
  const t = useT();
  const { go, pending } = useAct();
  return (
    <button type="button" className="text-ink-3 hover:text-rose text-xs hover:underline" disabled={pending} onClick={() => go(() => cancelPayChange(id))}>
      {t("Withdraw")}
    </button>
  );
}

export function BandDialog({ countries, band }: { countries: string[]; band?: Band }) {
  const t = useT();
  return (
    <FormDialog
      title={band ? t("Edit {name}", { name: `${band.level} · ${band.name}` }) : t("Add a pay band")}
      description={t("Midpoint is the market rate for a fully skilled person in the role.")}
      action={saveBand}
      trigger={
        band ? (
          <button type="button" className="text-ink-2 hover:text-ink text-xs underline">
            {t("Edit")}
          </button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus aria-hidden /> {t("Add band")}
          </Button>
        )
      }
    >
      {() => (
        <>
          {band ? <input type="hidden" name="id" value={band.id} /> : null}
          <div className="grid grid-cols-3 gap-3">
            <Field label={t("Level")} htmlFor="b-level">
              <input id="b-level" name="level" className="field" required defaultValue={band?.level} placeholder="L3" />
            </Field>
            <div className="col-span-2">
              <Field label={t("Name")} htmlFor="b-name">
                <input id="b-name" name="name" className="field" required defaultValue={band?.name} placeholder={t("Senior specialist")} />
              </Field>
            </div>
          </div>
          <Field label={t("Country")} htmlFor="b-country">
            <select id="b-country" name="country" className="field" defaultValue={band?.country ?? countries[0]}>
              {countries.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-3 gap-3">
            {(["min", "mid", "max"] as const).map((k) => (
              <Field key={k} label={k === "min" ? t("Minimum") : k === "mid" ? t("Midpoint") : t("Maximum")} htmlFor={`b-${k}`}>
                <input id={`b-${k}`} name={k} type="number" min="1" step="any" className="field" required defaultValue={band?.[k]} />
              </Field>
            ))}
          </div>
          <div className="flex justify-between">
            {band ? <RemoveBand id={band.id} /> : <span />}
            <SubmitButton pendingLabel={t("Saving")}>{t("Save band")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

function RemoveBand({ id }: { id: string }) {
  const t = useT();
  const { go, pending } = useAct();
  return (
    <button type="button" className="text-rose text-sm hover:underline" disabled={pending} onClick={() => go(() => deleteBand(id))}>
      {t("Remove band")}
    </button>
  );
}

export function NewCycleDialog({ countries, reviewCycles, today }: { countries: string[]; reviewCycles: string[]; today: string }) {
  const t = useT();
  const [m, setM] = useState(DEFAULT_MATRIX.map((r) => [...r]));
  const zones = [t("Below 0.9"), t("0.9 to 1.1"), t("Above 1.1")];
  const json = useMemo(() => JSON.stringify(m), [m]);
  return (
    <FormDialog
      title={t("New merit review")}
      description={t("Set the budget and guideline. Managers propose; you check fairness and release on one date.")}
      action={createCycle}
      side="right"
      trigger={
        <Button variant="outline" size="sm">
          <Plus aria-hidden /> {t("New merit review")}
        </Button>
      }
    >
      {() => (
        <>
          <input type="hidden" name="matrix" value={json} />
          <Field label={t("Name")} htmlFor="cy-name">
            <input id="cy-name" name="name" className="field" required defaultValue={`Merit review ${Number(today.slice(0, 4)) + 1}`} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Country")} htmlFor="cy-country">
              <select id="cy-country" name="country" className="field">
                {countries.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label={t("Budget (% of pay)")} htmlFor="cy-budget">
              <input id="cy-budget" name="budgetPct" type="number" step="0.1" min="0" max="50" className="field" required defaultValue={8} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Effective from")} htmlFor="cy-from">
              <input id="cy-from" name="effectiveFrom" type="date" className="field" required defaultValue={`${Number(today.slice(0, 4)) + 1}-04-01`} />
            </Field>
            <Field label={t("Ratings from")} htmlFor="cy-rev">
              <select id="cy-rev" name="reviewCycle" className="field">
                <option value="">{t("Latest review")}</option>
                {reviewCycles.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          </div>
          <fieldset>
            <legend className="label">{t("Guideline: raise % by rating and compa-ratio")}</legend>
            <table className="mt-1 w-full text-sm">
              <thead>
                <tr className="text-ink-3 text-xs">
                  <th className="py-1 text-start font-normal">{t("Rating")}</th>
                  {zones.map((z) => (
                    <th key={z} className="py-1 font-normal">
                      {z}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {m.map((row, r) => (
                  <tr key={r}>
                    <td className="py-1 font-medium">{r + 1}</td>
                    {row.map((v, z) => (
                      <td key={z} className="p-1">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="50"
                          aria-label={t("Rating {r}, {zone}", { r: r + 1, zone: zones[z]! })}
                          className="field tabular py-1 text-center"
                          value={v}
                          onChange={(e) => setM((prev) => prev.map((rr, i) => (i === r ? rr.map((vv, j) => (j === z ? Number(e.target.value) : vv)) : rr)))}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </fieldset>
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t("Creating")}>{t("Create review")}</SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}

export function Warn({ children }: { children: React.ReactNode }) {
  return (
    <p className="bg-marigold-soft text-marigold-ink flex items-start gap-2 rounded-lg px-3 py-2 text-sm">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {children}
    </p>
  );
}
