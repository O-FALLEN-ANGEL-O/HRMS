"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { logPayView } from "@/app/actions/pay";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/**
 * Pay figures stay blurred until someone chooses to look, so nobody reads
 * them over your shoulder. Opening another person's pay is logged. Access
 * itself is enforced on the server; this is about the screen.
 */
export function PayReveal({ employeeId, self, what, children }: { employeeId: string; self: boolean; what: string; children: React.ReactNode }) {
  const t = useT();
  const key = `hrp-pay:${employeeId}:${what}`;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem(key)) setShown(true);
    } catch {}
  }, [key]);
  const toggle = () => {
    const next = !shown;
    setShown(next);
    try {
      if (next) sessionStorage.setItem(key, "1");
      else sessionStorage.removeItem(key);
    } catch {}
    if (next && !self) void logPayView(employeeId, what);
  };
  return (
    <div className="relative">
      <div className={cn("transition-[filter] duration-300", shown ? "" : "pointer-events-none blur-md select-none")} aria-hidden={!shown}>
        {children}
      </div>
      <button
        type="button"
        onClick={toggle}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full text-xs font-medium",
          shown ? "text-ink-3 hover:text-ink mt-3" : "bg-surface border-line-strong absolute inset-0 m-auto h-9 w-fit border px-4 shadow-sm",
        )}
        aria-pressed={shown}
      >
        {shown ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
        {shown ? t("Hide pay") : t("Show pay")}
      </button>
    </div>
  );
}
