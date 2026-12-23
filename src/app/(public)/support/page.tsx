import type { Metadata } from "next";
import Link from "@/components/link";
import { PublicShell } from "@/components/public-shell";
import { getT } from "@/lib/i18n/server";
import { turnstileSiteKey } from "@/lib/turnstile";
import { CONTACT } from "@/lib/site-facts";
import { ContactForm } from "./form";

export const metadata: Metadata = {
  title: "Contact and support",
  description: "Ask a question, report a problem or talk about Enterprise. A person replies within one working day.",
  alternates: { canonical: "/support" },
};

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const [t, site, sp] = await Promise.all([getT(), turnstileSiteKey(), searchParams]);
  return (
    <PublicShell>
      <section className="mx-auto grid max-w-5xl gap-10 pt-8 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <h1 className="text-4xl">{t("Talk to a person")}</h1>
          <p className="text-ink-2 mt-4 text-lg">{t("Questions, problems, billing or a bigger rollout. We reply within one working day.")}</p>
          <ul className="text-ink-2 mt-8 space-y-3 text-sm">
            <li>
              {t("Already using HR+? The")}{" "}
              <Link className="link" href="/help">
                {t("help centre")}
              </Link>{" "}
              {t("answers most how-to questions, and Pip in the app can too.")}
            </li>
            <li>
              {t("Security issue? See")}{" "}
              <Link className="link" href="/security">
                {t("Security")}
              </Link>{" "}
              {t("for responsible disclosure.")}
            </li>
            <li>
              {t("Prefer email?")}{" "}
              <a className="link" href={`mailto:${CONTACT.email}`}>
                {CONTACT.email}
              </a>
            </li>
          </ul>
        </div>
        <ContactForm siteKey={site} topic={sp.topic} />
      </section>
    </PublicShell>
  );
}
