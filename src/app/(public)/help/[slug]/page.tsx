import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/link";
import { PublicShell } from "@/components/public-shell";
import { GUIDE, guideSlug } from "@/lib/assistant/intents";
import { getT } from "@/lib/i18n/server";

const find = (slug: string) => GUIDE.find((g) => guideSlug(g.title) === slug);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = find((await params).slug);
  return g ? { title: g.title, description: g.body.slice(0, 155), alternates: { canonical: `/help/${guideSlug(g.title)}` } } : { title: "Help" };
}

export default async function HelpArticle({ params }: { params: Promise<{ slug: string }> }) {
  const g = find((await params).slug);
  if (!g) notFound();
  const t = await getT();
  const related = GUIDE.filter((x) => x !== g && (x.href === g.href || x.personas?.join() === g.personas?.join())).slice(0, 4);
  const who = !g.personas
    ? t("Everyone")
    : g.personas.includes("manager")
      ? t("Managers, HR and admins")
      : g.personas.includes("hr")
        ? t("HR and admins")
        : t("Admins");
  return (
    <PublicShell current="/help">
      <article className="mx-auto max-w-2xl pt-8">
        <p className="text-sm">
          <Link className="link" href="/help">
            {t("Help centre")}
          </Link>
        </p>
        <h1 className="mt-3 text-4xl">{t(g.title)}</h1>
        <p className="text-ink-3 mt-2 text-sm">{t("For: {who}", { who })}</p>
        <p className="mt-6 text-lg leading-relaxed">{t(g.body)}</p>
        <p className="mt-8">
          <Link className="link font-medium" href={g.href}>
            {t("Open this in HR+")} →
          </Link>
        </p>
        {related.length ? (
          <section className="mt-12">
            <h2 className="text-xl">{t("Related")}</h2>
            <ul className="mt-3 space-y-2">
              {related.map((r) => (
                <li key={r.title}>
                  <Link className="link" href={`/help/${guideSlug(r.title)}`}>
                    {t(r.title)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="text-ink-2 border-line mt-12 border-t pt-6 text-sm">
          {t("Still stuck?")}{" "}
          <Link className="link" href="/support">
            {t("Talk to a person")}
          </Link>
          .
        </p>
      </article>
    </PublicShell>
  );
}
