"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowUp, Copy, KeyRound, Plug, Plus, Send, Trash2 } from "lucide-react";
import { addWebhook, createApiKey, deleteWebhook, revokeApiKey, saveApprovalRules, testWebhook } from "@/app/actions/integrations";
import { Button, Field, SubmitButton } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

type R = { ok: boolean; message?: string; error?: string; data?: unknown } | null;
function useResult(state: R) {
  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(state.message);
    else toast.error(state.error);
  }, [state]);
}

type Step = { who: "skip" | "people" | "admin"; over?: number | null };
type Flow = "leave" | "expense";

export function ApprovalRulesForm({ flows, currency }: { flows: Record<Flow, Step[]>; currency: string }) {
  const t = useT();
  const [state, action] = useActionState(saveApprovalRules, null);
  const [f, setF] = useState(flows);
  useResult(state);
  const set = (k: Flow, steps: Step[]) => setF((x) => ({ ...x, [k]: steps }));
  const whoLabel = { skip: t("Their manager's manager"), people: t("People team"), admin: t("An admin") };
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="flows" value={JSON.stringify(f)} />
      <p className="text-ink-2 text-sm">{t("Every request goes to the person's manager first. Add steps that follow, each always or only above a limit.")}</p>
      {(["leave", "expense"] as const).map((k) => (
        <fieldset key={k} className="space-y-2">
          <legend className="font-display mb-1 font-semibold">{k === "leave" ? t("Time off") : t("Expenses")}</legend>
          <ol className="space-y-2 text-sm">
            <li className="bg-surface-2 flex items-center gap-2 rounded-lg px-3 py-2">
              <span className="text-ink-3 tabular w-5">1</span> {t("Their manager, or a stand-in")}
            </li>
            {f[k].map((s, i) => (
              <li key={i} className="border-line flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2">
                <span className="text-ink-3 tabular w-5">{i + 2}</span>
                <label className="sr-only" htmlFor={`${k}-who-${i}`}>
                  {t("Approver")}
                </label>
                <select
                  id={`${k}-who-${i}`}
                  className="field h-8 w-auto py-0"
                  value={s.who}
                  onChange={(e) =>
                    set(
                      k,
                      f[k].map((x, j) => (j === i ? { ...x, who: e.target.value as Step["who"] } : x)),
                    )
                  }
                >
                  {(["skip", "people", "admin"] as const).map((w) => (
                    <option key={w} value={w}>
                      {whoLabel[w]}
                    </option>
                  ))}
                </select>
                <label className="text-ink-2 flex items-center gap-1.5" htmlFor={`${k}-over-${i}`}>
                  {k === "leave" ? t("when over (days)") : t("when over ({currency})", { currency })}
                </label>
                <input
                  id={`${k}-over-${i}`}
                  type="number"
                  min={0}
                  step={k === "leave" ? 0.5 : 1}
                  placeholder={t("always")}
                  className="field tabular h-8 w-24 py-0"
                  value={s.over ?? ""}
                  onChange={(e) =>
                    set(
                      k,
                      f[k].map((x, j) => (j === i ? { ...x, over: e.target.value === "" ? null : Number(e.target.value) } : x)),
                    )
                  }
                />
                <span className="ms-auto flex gap-1">
                  <button
                    type="button"
                    className="text-ink-3 hover:text-ink rounded p-1 disabled:opacity-30"
                    aria-label={t("Move up")}
                    disabled={i === 0}
                    onClick={() => {
                      const n = [...f[k]];
                      [n[i - 1], n[i]] = [n[i]!, n[i - 1]!];
                      set(k, n);
                    }}
                  >
                    <ArrowUp className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="text-ink-3 hover:text-ink rounded p-1"
                    aria-label={t("Remove step")}
                    onClick={() =>
                      set(
                        k,
                        f[k].filter((_, j) => j !== i),
                      )
                    }
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </span>
              </li>
            ))}
          </ol>
          {f[k].length < 4 ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => set(k, [...f[k], { who: "people", over: null }])}>
              <Plus aria-hidden /> {t("Add step")}
            </Button>
          ) : null}
        </fieldset>
      ))}
      <p className="text-ink-3 text-xs">
        {t("Someone who could decide a later step approves it in one go. Managers can name a stand-in while they're away, from My account.")}
      </p>
      <div className="flex justify-end">
        <SubmitButton size="sm" pendingLabel={t("Saving")}>
          {t("Save")}
        </SubmitButton>
      </div>
    </form>
  );
}

export function Webhooks({
  admin,
  hooks,
}: {
  admin: boolean;
  hooks: { id: string; kind: string; url: string; lastStatus: string | null; secret: string | null }[];
}) {
  const t = useT();
  const [state, action] = useActionState(addWebhook, null);
  const [pending, start] = useTransition();
  useResult(state);
  const act = (p: Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await p;
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });
  return (
    <div className="space-y-4">
      <p className="text-ink-2 text-sm">{t("Post leave, expenses, payroll, joiners and signatures to a Slack or Teams channel, or to your own system.")}</p>
      <ul className="divide-line divide-y text-sm">
        {hooks.map((h) => (
          <li key={h.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="w-14 font-medium capitalize">{h.kind}</span>
            <span className="text-ink-2 min-w-0 flex-1 truncate font-mono text-xs">{h.url}</span>
            <span className="text-ink-3 text-xs">{h.lastStatus ?? t("Not used yet")}</span>
            {admin ? (
              <>
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(testWebhook(h.id))}>
                  <Send aria-hidden /> {t("Test")}
                </Button>
                <Button size="icon" variant="ghost" aria-label={t("Disconnect")} disabled={pending} onClick={() => act(deleteWebhook(h.id))}>
                  <Trash2 />
                </Button>
              </>
            ) : null}
            {h.secret ? (
              <p className="text-ink-3 w-full text-xs">
                {t("Signing secret")}: <span className="font-mono">{h.secret}</span>
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {admin ? (
        <form action={action} className="grid gap-3 sm:grid-cols-[8rem_1fr_auto] sm:items-end">
          <Field label={t("Where")} htmlFor="whkind">
            <select id="whkind" name="kind" className="field">
              <option value="slack">Slack</option>
              <option value="teams">Microsoft Teams</option>
              <option value="generic">{t("Webhook (JSON)")}</option>
            </select>
          </Field>
          <Field label={t("Incoming webhook URL")} htmlFor="whurl">
            <input id="whurl" name="url" type="url" required placeholder="https://hooks.slack.com/services/…" className="field" />
          </Field>
          <SubmitButton pendingLabel={t("Connecting")}>
            <Plug aria-hidden /> {t("Connect")}
          </SubmitButton>
        </form>
      ) : null}
    </div>
  );
}

export function ApiKeys({ admin, keys }: { admin: boolean; keys: { id: string; name: string; prefix: string; lastUsed: string | null; created: string }[] }) {
  const t = useT();
  const [state, action] = useActionState(createApiKey, null);
  const [shown, setShown] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      setShown((state.data as { key: string }).key);
      toast.success(state.message);
    } else toast.error(state.error);
  }, [state]);
  return (
    <div className="space-y-4">
      <p className="text-ink-2 text-sm">
        {t("Read people, leave and attendance from other systems.")} <code className="bg-surface-2 rounded px-1 text-xs">GET /api/v1/employees</code>{" "}
        <code className="bg-surface-2 rounded px-1 text-xs">/api/v1/leave</code> <code className="bg-surface-2 rounded px-1 text-xs">/api/v1/attendance</code>{" "}
        {t("with")} <code className="bg-surface-2 rounded px-1 text-xs">Authorization: Bearer &lt;key&gt;</code>
      </p>
      {shown ? (
        <div className="bg-marigold-soft rounded-[10px] p-3">
          <p className="text-marigold-ink text-xs font-medium">{t("Copy this key now. It won't be shown again.")}</p>
          <div className="mt-2 flex gap-2">
            <input readOnly value={shown} className="field font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label={t("API key")} />
            <Button
              size="icon"
              variant="outline"
              aria-label={t("Copy")}
              onClick={() => navigator.clipboard.writeText(shown).then(() => toast.success(t("Copied")))}
            >
              <Copy />
            </Button>
          </div>
        </div>
      ) : null}
      <ul className="divide-line divide-y text-sm">
        {keys.map((k) => (
          <li key={k.id} className="flex items-center gap-3 py-2">
            <KeyRound className="text-ink-3 size-4" aria-hidden />
            <span className="flex-1">
              <span className="font-medium">{k.name}</span> <span className="text-ink-3 font-mono text-xs">{k.prefix}…</span>
              <span className="text-ink-3 block text-xs">
                {t("Created {date}", { date: k.created })} · {k.lastUsed ? t("used {when}", { when: k.lastUsed }) : t("never used")}
              </span>
            </span>
            {admin ? (
              <Button size="sm" variant="danger" disabled={pending} onClick={() => start(async () => void (await revokeApiKey(k.id)))}>
                {t("Revoke")}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {admin ? (
        <form action={action} className="flex items-end gap-3">
          <Field label={t("New key name")} htmlFor="keyname" className="flex-1">
            <input id="keyname" name="name" required placeholder={t("e.g. Payroll export")} className="field" />
          </Field>
          <SubmitButton pendingLabel={t("Creating")}>{t("Create key")}</SubmitButton>
        </form>
      ) : null}
    </div>
  );
}
