"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signUp } from "@/app/actions/auth";
import { SubmitButton } from "@/components/ui-base";
import { useT } from "@/lib/i18n/client";
import { AuthFrame } from "../auth-frame";

export function SignupForm({
  defaultCountry,
  countries,
  industries,
  sizes,
}: {
  defaultCountry: string;
  countries: { code: string; name: string; flag: string }[];
  industries: { key: string; label: string }[];
  sizes: string[];
}) {
  const t = useT();
  const [state, action] = useActionState(signUp, null);
  const err = (k: string) => (state && !state.ok ? state.fieldErrors?.[k] : undefined);
  return (
    <AuthFrame
      title={t("Set up your company")}
      intro={t("Free while in preview. You'll add offices, people and policies next — it takes about five minutes.")}
      footer={
        <>
          {t("Already on HR+?")}{" "}
          <Link className="link" href="/login">
            {t("Sign in")}
          </Link>
        </>
      }
    >
      <form action={action} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="company">
            {t("Company name")}
          </label>
          <input id="company" name="company" required className="field" aria-invalid={!!err("company")} autoComplete="organization" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="country">
              {t("Headquarters")}
            </label>
            <select id="country" name="country" className="field" defaultValue={defaultCountry}>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="size">
              {t("People")}
            </label>
            <select id="size" name="size" className="field" defaultValue="11-50">
              {sizes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="industry">
            {t("Industry")}
          </label>
          <select id="industry" name="industry" className="field" defaultValue="technology">
            {industries.map((i) => (
              <option key={i.key} value={i.key}>
                {t(i.label)}
              </option>
            ))}
          </select>
        </div>
        <hr className="border-line" />
        <div>
          <label className="label" htmlFor="name">
            {t("Your name")}
          </label>
          <input id="name" name="name" required className="field" aria-invalid={!!err("name")} autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="email">
            {t("Work email")}
          </label>
          <input id="email" name="email" type="email" required className="field" aria-invalid={!!err("email")} autoComplete="email" />
        </div>
        <div>
          <label className="label" htmlFor="password">
            {t("Password")}
          </label>
          <input id="password" name="password" type="password" minLength={10} required className="field" aria-invalid={!!err("password")} autoComplete="new-password" />
          <p className="text-ink-3 mt-1 text-xs">{t("At least 10 characters.")}</p>
        </div>
        {state && !state.ok ? (
          <p role="alert" className="bg-rose-soft text-rose rounded-lg px-3 py-2 text-sm">
            {t(state.error)}
          </p>
        ) : null}
        <SubmitButton className="w-full" pendingLabel={t("Creating your company")}>
          {t("Create company")}
        </SubmitButton>
      </form>
    </AuthFrame>
  );
}
