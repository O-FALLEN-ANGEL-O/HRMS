"use client";

import { useActionState } from "react";
import { sendContact } from "@/app/actions/contact";
import { Turnstile } from "@/components/turnstile";
import { Field, SubmitButton } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

const TOPICS = [
  ["question", "A question"],
  ["bug", "Something isn't working"],
  ["billing", "Billing"],
  ["enterprise", "Enterprise"],
  ["privacy", "Privacy or my data"],
  ["security", "Security"],
] as const;

export function ContactForm({ siteKey, topic }: { siteKey: string | null; topic?: string }) {
  const t = useT();
  const [state, action] = useActionState(sendContact, null);
  const fe = state && !state.ok ? state.fieldErrors : undefined;
  if (state?.ok)
    return (
      <div role="status" className="border-line bg-surface rounded-[16px] border p-6">
        <p className="font-display text-xl font-semibold">{t("Message sent")}</p>
        <p className="text-ink-2 mt-2">{state.message}</p>
      </div>
    );
  return (
    <form action={action} className="border-line bg-surface space-y-4 rounded-[16px] border p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Your name")} htmlFor="c-name">
          <input id="c-name" aria-invalid={!!fe?.name} name="name" className="field" autoComplete="name" required maxLength={80} />
        </Field>
        <Field label={t("Email")} htmlFor="c-email">
          <input id="c-email" aria-invalid={!!fe?.email} name="email" type="email" className="field" autoComplete="email" required maxLength={120} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Company (optional)")} htmlFor="c-company">
          <input id="c-company" name="company" className="field" autoComplete="organization" maxLength={120} />
        </Field>
        <Field label={t("About")} htmlFor="c-topic">
          <select id="c-topic" name="topic" className="field" defaultValue={TOPICS.some(([k]) => k === topic) ? topic : "question"}>
            {TOPICS.map(([k, l]) => (
              <option key={k} value={k}>
                {t(l)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={t("Message")} htmlFor="c-message">
        <textarea id="c-message" aria-invalid={!!fe?.message} name="message" className="field min-h-36" required minLength={10} maxLength={4000} />
      </Field>
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
        <label htmlFor="c-website">Website</label>
        <input id="c-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <Turnstile siteKey={siteKey} />
      {state && !state.ok ? (
        <p role="alert" className="bg-rose-soft text-rose rounded-lg px-3 py-2 text-sm">
          {state.error}
        </p>
      ) : null}
      <SubmitButton>{t("Send")}</SubmitButton>
    </form>
  );
}
