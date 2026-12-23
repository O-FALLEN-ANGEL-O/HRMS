import type { Metadata } from "next";
import { PublicShell } from "@/components/public-shell";
import { GUIDE, guideSlug } from "@/lib/assistant/intents";
import { getT } from "@/lib/i18n/server";
import { HelpSearch } from "./search";

export const metadata: Metadata = {
  title: "Help centre",
  description: "How to use HR+: time off, attendance, payroll, documents, approvals, setup and billing.",
  alternates: { canonical: "/help" },
};

/** The same articles Pip, the in-app assistant, answers from. */
export default async function HelpPage() {
  const t = await getT();
  const groups = [
    { name: t("For everyone"), items: GUIDE.filter((g) => !g.personas) },
    { name: t("For managers"), items: GUIDE.filter((g) => g.personas?.includes("manager") && !g.personas.includes("employee")) },
    { name: t("For HR and admins"), items: GUIDE.filter((g) => g.personas && !g.personas.includes("manager")) },
  ].map((g) => ({ name: g.name, items: g.items.map((i) => ({ slug: guideSlug(i.title), title: t(i.title), body: t(i.body) })) }));
  return (
    <PublicShell current="/help">
      <section className="mx-auto max-w-3xl pt-8">
        <h1 className="text-4xl">{t("Help centre")}</h1>
        <p className="text-ink-2 mt-3 text-lg">{t("Short answers for using HR+. Inside the app, Pip answers these too, with your own numbers.")}</p>
        <HelpSearch groups={groups} />
      </section>
    </PublicShell>
  );
}
