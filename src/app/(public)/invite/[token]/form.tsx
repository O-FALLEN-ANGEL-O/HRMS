"use client";

import Link from "@/components/link";
import { useActionState } from "react";
import { acceptInvite } from "@/app/actions/auth";
import { SubmitButton } from "@/components/ui-base";
import { useT } from "@/lib/i18n/client";
import { AuthFrame } from "../../auth-frame";

export function InviteForm({ token, who }: { token: string; who: { name: string; company: string; email: string } | null }) {
  const t = useT();
  const [state, action] = useActionState(acceptInvite, null);
  if (!who)
    return (
      <AuthFrame title={t("This link has expired")} intro={t("Invite and reset links work once and last 14 days. Ask your HR team to send a new one.")}>
        <Link href="/login" className="link">
          {t("Go to sign in")}
        </Link>
      </AuthFrame>
    );
  return (
    <AuthFrame
      title={t("Welcome, {name}", { name: who.name.split(" ")[0]! })}
      intro={t("Choose a password to join {company} on HR+.", { company: who.company })}
    >
      <form action={action} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <input type="email" value={who.email} readOnly autoComplete="username" className="sr-only" tabIndex={-1} aria-hidden />
        <div>
          <label className="label" htmlFor="password">
            {t("New password")}
          </label>
          <input id="password" name="password" type="password" minLength={10} required className="field" autoComplete="new-password" />
          <p className="text-ink-3 mt-1 text-xs">{t("At least 10 characters.")}</p>
        </div>
        <div>
          <label className="label" htmlFor="confirm">
            {t("Repeat password")}
          </label>
          <input id="confirm" name="confirm" type="password" required className="field" autoComplete="new-password" />
        </div>
        {state && !state.ok ? (
          <p role="alert" className="bg-rose-soft text-rose rounded-lg px-3 py-2 text-sm">
            {t(state.error)}
          </p>
        ) : null}
        <SubmitButton className="w-full" pendingLabel={t("Saving")}>
          {t("Set password and sign in")}
        </SubmitButton>
      </form>
    </AuthFrame>
  );
}
