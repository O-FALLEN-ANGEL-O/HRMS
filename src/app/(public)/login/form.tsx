"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn } from "@/app/actions/auth";
import { SubmitButton } from "@/components/ui-base";
import { useT } from "@/lib/i18n/client";
import { AuthFrame } from "../auth-frame";

export function LoginForm() {
  const t = useT();
  const [state, action] = useActionState(signIn, null);
  return (
    <AuthFrame
      title={t("Sign in to HR+")}
      intro={t("Use the email your company added you with.")}
      footer={
        <>
          {t("New to HR+?")}{" "}
          <Link className="link" href="/signup">
            {t("Set up your company")}
          </Link>{" "}
          ·{" "}
          <Link className="link" href="/#try">
            {t("Try the demo")}
          </Link>
        </>
      }
    >
      <form action={action} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">
            {t("Work email")}
          </label>
          <input id="email" name="email" type="email" autoComplete="email" required className="field" />
        </div>
        <div>
          <label className="label" htmlFor="password">
            {t("Password")}
          </label>
          <input id="password" name="password" type="password" autoComplete="current-password" required className="field" />
        </div>
        {state && !state.ok ? (
          <p role="alert" className="bg-rose-soft text-rose rounded-lg px-3 py-2 text-sm">
            {t(state.error)}
          </p>
        ) : null}
        <SubmitButton className="w-full" pendingLabel={t("Signing in")}>
          {t("Sign in")}
        </SubmitButton>
        <p className="text-ink-3 text-xs">{t("Forgot your password? Ask your HR team to send you a new access link.")}</p>
      </form>
    </AuthFrame>
  );
}
