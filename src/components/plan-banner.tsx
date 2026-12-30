import Link from "@/components/link";
import { Sparkles } from "lucide-react";
import { planState } from "@/lib/billing";
import { getT } from "@/lib/i18n/server";
import { daysBetween } from "@/lib/utils";

/** For admins: the trial is ending, or the company is past the Free plan's people limit. Silent otherwise. */
export async function PlanBanner({ orgId }: { orgId: string }) {
  // planState counts in UTC days, the same way trials are set, so the count never runs a day short.
  const s = await planState(orgId).catch(() => null);
  if (!s) return null;
  const t = await getT();
  let text: string | null = null;
  if (s.plan === "trial" && s.trialEnds) {
    const left = daysBetween(new Date().toISOString().slice(0, 10), s.trialEnds);
    if (left <= 7)
      text =
        s.active > 10
          ? t("Your Growth trial ends in {n} days. You have {active} people; Free covers 10, so upgrade to keep adding people.", {
              n: Math.max(0, left),
              active: s.active,
            })
          : t("Your Growth trial ends in {n} days. With {active} people you can stay on Free, or upgrade any time.", {
              n: Math.max(0, left),
              active: s.active,
            });
  } else if (s.plan === "free" && s.limit !== null && s.active >= s.limit) {
    text = t("You're at the Free plan's {n} people. Upgrade to Growth to add more; nothing you have is locked.", { n: s.limit });
  } else if (s.billing?.status === "past_due") {
    text = t("Your last payment didn't go through. Razorpay will retry; check your card or UPI mandate.");
  }
  if (!text) return null;
  return (
    <div className="bg-marigold-soft text-ink mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[12px] px-4 py-3 text-sm">
      <Sparkles className="text-marigold-ink size-4 shrink-0" aria-hidden />
      <span className="flex-1">{text}</span>
      <Link href="/settings/billing" className="text-marigold-ink font-semibold hover:underline">
        {t("Plan & billing")}
      </Link>
    </div>
  );
}
