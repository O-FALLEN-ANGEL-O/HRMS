"use client";

import { useState, useTransition } from "react";
import { MailCheck } from "lucide-react";
import { resendVerification } from "@/app/actions/auth";
import { useT } from "@/lib/i18n/client";

/** Asks an admin to confirm their email, so password resets and alerts can reach them. */
export function VerifyBanner({ email }: { email: string }) {
  const t = useT();
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="bg-sky-soft text-ink mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[12px] px-4 py-3 text-sm">
      <MailCheck className="text-sky size-4 shrink-0" aria-hidden />
      <span className="flex-1">{t("Confirm {email} so HR+ can send you password resets and alerts.", { email })}</span>
      <button
        disabled={pending || sent}
        onClick={() => start(async () => void (await resendVerification(), setSent(true)))}
        className="text-sky font-semibold hover:underline disabled:opacity-60"
      >
        {sent ? t("Sent. Check your inbox.") : t("Resend email")}
      </button>
    </div>
  );
}
