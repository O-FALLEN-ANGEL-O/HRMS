"use client";

import { useMemo, useState } from "react";
import Link from "@/components/link";
import { useT } from "@/lib/i18n/client";

type Group = { name: string; items: { slug: string; title: string; body: string }[] };

export function HelpSearch({ groups }: { groups: Group[] }) {
  const t = useT();
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return groups;
    return groups.map((g) => ({ ...g, items: g.items.filter((i) => words.every((w) => `${i.title} ${i.body}`.toLowerCase().includes(w))) }));
  }, [q, groups]);
  const total = shown.reduce((n, g) => n + g.items.length, 0);
  return (
    <>
      <label htmlFor="help-q" className="sr-only">
        {t("Search help")}
      </label>
      <input
        id="help-q"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("Search, e.g. payslip, holiday, invite")}
        className="field mt-6 w-full text-base"
      />
      {total === 0 ? (
        <p className="text-ink-2 mt-8">
          {t("Nothing matches. Try another word, or")}{" "}
          <Link className="link" href="/support">
            {t("ask a person")}
          </Link>
          .
        </p>
      ) : null}
      {shown
        .filter((g) => g.items.length)
        .map((g) => (
          <section key={g.name} className="mt-10">
            <h2 className="text-ink-3 text-sm font-semibold tracking-wide uppercase">{g.name}</h2>
            <ul className="border-line divide-line mt-3 divide-y border-y">
              {g.items.map((i) => (
                <li key={i.slug}>
                  <Link href={`/help/${i.slug}`} className="hover:bg-surface-2 block px-1 py-4">
                    <span className="block font-medium">{i.title}</span>
                    <span className="text-ink-2 mt-0.5 line-clamp-1 block text-sm">{i.body}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
    </>
  );
}
