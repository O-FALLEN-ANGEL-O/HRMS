import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/components/link";
import { PublicShell } from "@/components/public-shell";
import { FEATURE_PAGES } from "@/lib/feature-pages";
import { getT } from "@/lib/i18n/server";

export const metadata: Metadata = {
  title: "Features",
  description: "Everything in HR+: people, time off, attendance, payroll for five countries, documents, approvals, pay reviews, hiring and an HR assistant.",
  alternates: { canonical: "/features" },
};

export default async function FeaturesPage() {
  const t = await getT();
  return (
    <PublicShell current="/features">
      <section className="mx-auto max-w-3xl pt-8 pb-10 text-center">
        <h1 className="text-4xl sm:text-5xl">{t("Everything HR, in one place")}</h1>
        <p className="text-ink-2 mx-auto mt-4 max-w-xl text-lg">{t("All of it is in every plan, including Free.")}</p>
      </section>
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURE_PAGES.map((f, i) => (
          // The first row is on screen; the rest skip layout until scrolled near.
          <li key={f.slug} className={i > 2 ? "cv-auto" : undefined} style={i > 2 ? ({ "--cv-h": "380px" } as React.CSSProperties) : undefined}>
            <Link
              href={`/features/${f.slug}`}
              className="border-line bg-surface hover:border-line-strong block h-full overflow-hidden rounded-[16px] border transition-colors"
            >
              <Image
                src={`/shots/${f.shot}.webp`}
                alt=""
                width={1440}
                height={900}
                className="border-line aspect-[16/10] w-full border-b object-cover object-top"
                sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
              />
              <div className="p-5">
                <h2 className="text-lg">{t(f.name)}</h2>
                <p className="text-ink-2 mt-1 text-sm">{t(f.lead)}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </PublicShell>
  );
}
