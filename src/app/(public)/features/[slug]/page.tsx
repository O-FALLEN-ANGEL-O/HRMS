import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import Link from "@/components/link";
import { Button } from "@/components/ui-base";
import { PublicShell } from "@/components/public-shell";
import { FEATURE_PAGES } from "@/lib/feature-pages";
import { GUIDE, guideSlug } from "@/lib/assistant/intents";
import { getT } from "@/lib/i18n/server";

const find = (slug: string) => FEATURE_PAGES.find((f) => f.slug === slug);

export function generateStaticParams() {
  return FEATURE_PAGES.map((f) => ({ slug: f.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const f = find((await params).slug);
  return f
    ? { title: f.name, description: f.lead, alternates: { canonical: `/features/${f.slug}` }, openGraph: { images: [`/shots/${f.shot}.webp`] } }
    : { title: "Features" };
}

export default async function FeaturePage({ params }: { params: Promise<{ slug: string }> }) {
  const f = find((await params).slug);
  if (!f) notFound();
  const t = await getT();
  const help = (f.help ?? []).map((s) => GUIDE.find((g) => guideSlug(g.title) === s)).filter((g): g is (typeof GUIDE)[number] => !!g);
  const i = FEATURE_PAGES.indexOf(f);
  const next = FEATURE_PAGES[(i + 1) % FEATURE_PAGES.length]!;
  return (
    <PublicShell current="/features">
      <article className="pt-8">
        <p className="text-sm">
          <Link className="link" href="/features">
            {t("Features")}
          </Link>
        </p>
        <div className="mt-4 grid items-start gap-10 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <h1 className="text-4xl sm:text-5xl">{t(f.name)}</h1>
            <p className="text-ink-2 mt-4 text-lg">{t(f.lead)}</p>
            <ul className="mt-6 space-y-2.5">
              {f.points.map((p) => (
                <li key={p} className="flex gap-2.5">
                  <Check className="text-teal mt-1 size-4 shrink-0" aria-hidden />
                  {t(p)}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild variant="accent">
                <Link href="/signup">{t("Start free")}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/#try">{t("Try the live demo")}</Link>
              </Button>
            </div>
          </div>
          <Image
            src={`/shots/${f.shot}.webp`}
            alt={t("{name} in HR+", { name: t(f.name) })}
            width={1440}
            height={900}
            priority
            className="border-line rounded-[14px] border shadow-[var(--shadow)]"
            sizes="(min-width: 1024px) 55vw, 100vw"
          />
        </div>
        {help.length ? (
          <section className="cv-auto mt-16 max-w-2xl" style={{ "--cv-h": "360px" } as React.CSSProperties}>
            <h2 className="text-xl">{t("How it works")}</h2>
            <ul className="mt-3 space-y-2">
              {help.map((h) => (
                <li key={h.title}>
                  <Link className="link" href={`/help/${guideSlug(h.title)}`}>
                    {t(h.title)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="border-line mt-16 border-t pt-6">
          <Link className="link" href={`/features/${next.slug}`}>
            {t("Next: {name}", { name: t(next.name) })} →
          </Link>
        </p>
      </article>
    </PublicShell>
  );
}
