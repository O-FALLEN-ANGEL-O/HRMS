import type { Metadata } from "next";
import { CheckCircle2, CircleDashed, XCircle } from "lucide-react";
import { PublicShell } from "@/components/public-shell";
import { getEnv, orgStub } from "@/db/client";
import { cached } from "@/lib/cache";
import { getT } from "@/lib/i18n/server";
import { billingConfigured } from "@/lib/razorpay";
import { CONTACT } from "@/lib/site-facts";

export const metadata: Metadata = {
  title: "Status",
  description: "Live health of HR+: app, databases, email, assistant and payments.",
  alternates: { canonical: "/status" },
};

type Check = { name: string; state: "ok" | "down" | "off"; ms?: number; note: string };

async function timed(fn: () => Promise<unknown>) {
  const t0 = Date.now();
  try {
    await Promise.race([fn(), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 5000))]);
    return { ok: true, ms: Date.now() - t0 };
  } catch {
    return { ok: false, ms: Date.now() - t0 };
  }
}

/** Checked at most once a minute, whoever asks, so the page can't be used to load the service. */
async function checks(): Promise<{ at: string; items: Check[] }> {
  return cached("status:v1", 60, async () => {
    const env = await getEnv();
    const [d1, dobj] = await Promise.all([timed(() => env.DB.prepare("SELECT 1").first()), timed(async () => (await orgStub("demo")).exists())]);
    const e = env as unknown as { RESEND_API_KEY?: string; EMAIL_FROM?: string };
    const items: Check[] = [
      { name: "App", state: "ok", note: "Pages and sign-in" },
      { name: "Company directory", state: d1.ok ? "ok" : "down", ms: d1.ms, note: "Accounts and sign-in lookup (D1)" },
      { name: "Company data", state: dobj.ok ? "ok" : "down", ms: dobj.ms, note: "Each company's own database (Durable Objects)" },
      { name: "Email", state: e.RESEND_API_KEY && e.EMAIL_FROM ? "ok" : "off", note: "Invites, resets and alerts" },
      { name: "Assistant", state: env.AI ? "ok" : "off", note: "Falls back to built-in answers if the AI model is slow or down" },
      { name: "Payments", state: (await billingConfigured()) ? "ok" : "off", note: "Razorpay checkout for Growth" },
    ];
    return { at: new Date().toISOString(), items };
  });
}

export default async function StatusPage() {
  const t = await getT();
  const { at, items } = await checks();
  const down = items.filter((i) => i.state === "down");
  const icon = {
    ok: <CheckCircle2 className="text-teal size-5" aria-hidden />,
    down: <XCircle className="text-rose size-5" aria-hidden />,
    off: <CircleDashed className="text-ink-3 size-5" aria-hidden />,
  };
  const label = { ok: t("Working"), down: t("Problem"), off: t("Not switched on") };
  return (
    <PublicShell>
      <section className="mx-auto max-w-2xl pt-8">
        <h1 className="text-4xl">{down.length ? t("Some things aren't working") : t("Everything is working")}</h1>
        <p className="text-ink-2 mt-3">
          {t("Checked {time} UTC. Refreshes every minute.", { time: at.slice(11, 16) })} {down.length ? t("We've been alerted. Your data is safe.") : null}
        </p>
        <ul className="border-line divide-line bg-surface mt-8 divide-y rounded-[16px] border">
          {items.map((i) => (
            <li key={i.name} className="flex items-center gap-3 px-5 py-4">
              {icon[i.state]}
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{t(i.name)}</span>
                <span className="text-ink-3 block text-sm">{t(i.note)}</span>
              </span>
              <span className="text-ink-2 text-sm">
                {label[i.state]}
                {i.ms !== undefined && i.state === "ok" ? ` · ${i.ms} ms` : ""}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-ink-3 mt-6 text-sm">{t("Something wrong that isn't shown here? Email {email}.", { email: CONTACT.email })}</p>
      </section>
    </PublicShell>
  );
}
