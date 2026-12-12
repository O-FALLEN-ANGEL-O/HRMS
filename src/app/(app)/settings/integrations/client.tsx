"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Copy, KeyRound, Plug, Send, Trash2 } from "lucide-react";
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

export function ApprovalRulesForm({ rules, currency }: { rules: { leaveDaysOver?: number | null; expenseOver?: number | null }; currency: string }) {
  const t = useT();
  const [state, action] = useActionState(saveApprovalRules, null);
  useResult(state);
  return (
    <form action={action} className="space-y-3">
      <p className="text-ink-2 text-sm">
        {t("Requests go to the person's manager. Above these limits they also need the People team's approval. Leave blank for one step.")}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Leave longer than (days)")} htmlFor="leaveDaysOver">
          <input id="leaveDaysOver" name="leaveDaysOver" type="number" min={0} step="0.5" className="field tabular" defaultValue={rules.leaveDaysOver ?? ""} />
        </Field>
        <Field label={t("Expenses above ({currency})", { currency })} htmlFor="expenseOver">
          <input id="expenseOver" name="expenseOver" type="number" min={0} className="field tabular" defaultValue={rules.expenseOver ?? ""} />
        </Field>
      </div>
      <p className="text-ink-3 text-xs">{t("Managers can also name a stand-in while they're away, from My account.")}</p>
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
