import { gte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { getFmt } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { Panel, Pill, Stat } from "@/components/ui";
import { OUTFITS } from "@/components/assistant/mascot";
import type { Persona } from "@/lib/assistant/intents";

export const metadata = { title: "Assistant" };

const norm = (q: string) =>
  q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

function top(rows: { question: string }[], n = 8) {
  const groups = new Map<string, { text: string; count: number }>();
  for (const r of rows) {
    if (r.question === "[private]") continue;
    const k = norm(r.question);
    const g = groups.get(k);
    if (g) g.count++;
    else groups.set(k, { text: r.question, count: 1 });
  }
  return [...groups.values()].sort((a, b) => b.count - a.count).slice(0, n);
}

/** What people ask Pip, what it couldn't answer and how answers were rated. Questions are shown without names. */
export default async function AssistantInsights() {
  const db = await getDb();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [t, fmt, rows] = await Promise.all([getT(), getFmt(), db.select().from(schema.assistantLog).where(gte(schema.assistantLog.createdAt, since))]);

  const total = rows.length;
  const answered = rows.filter((r) => r.answered).length;
  const rated = rows.filter((r) => r.rating !== null);
  const helpful = rated.filter((r) => r.rating === 1).length;
  const askers = new Set(rows.map((r) => r.employeeId)).size;
  const sensitive = rows.filter((r) => r.source === "sensitive" || r.question === "[private]").length;
  const byRole = Object.entries(rows.reduce<Record<string, number>>((a, r) => ((a[r.role] = (a[r.role] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);

  const List = ({ items, empty }: { items: { text: string; count: number }[]; empty: string }) =>
    items.length ? (
      <ul className="divide-line divide-y text-sm">
        {items.map((i) => (
          <li key={i.text} className="flex items-center justify-between gap-3 px-5 py-2.5">
            <span>{i.text}</span>
            <Pill>{fmt.number(i.count)}×</Pill>
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-ink-2 px-5 py-6 text-sm">{empty}</p>
    );

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("Questions, last 30 days")} value={fmt.number(total)} sub={t("from {n} people", { n: askers })} />
        <Stat label={t("Answered")} value={total ? fmt.percent(answered / total) : "—"} sub={t("had something to go on")} />
        <Stat label={t("Rated helpful")} value={rated.length ? fmt.percent(helpful / rated.length) : "—"} sub={t("{n} ratings", { n: rated.length })} />
        <Stat label={t("Sent to a person")} value={fmt.number(sensitive)} sub={t("sensitive topics, words not stored")} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t("Couldn't answer")} bodyClassName="p-0">
          <p className="text-ink-3 border-line border-b px-5 py-2 text-xs">
            {t("Add a policy or document that covers these and Pip will use it straight away.")}
          </p>
          <List items={top(rows.filter((r) => !r.answered))} empty={t("Nothing yet — every question had an answer.")} />
        </Panel>
        <Panel title={t("Rated not helpful")} bodyClassName="p-0">
          <List items={top(rows.filter((r) => r.rating === -1))} empty={t("No thumbs-down so far.")} />
        </Panel>
        <Panel title={t("Most asked")} bodyClassName="p-0">
          <List items={top(rows, 10)} empty={t("No questions yet. Pip lives in the corner of every page — try it.")} />
        </Panel>
        <Panel title={t("Who asks")}>
          {byRole.length ? (
            <ul className="space-y-2.5 text-sm">
              {byRole.map(([role, n]) => {
                const o = OUTFITS[role as Persona] ?? OUTFITS.employee;
                return (
                  <li key={role} className="flex items-center gap-3">
                    <span className="w-28 shrink-0">{t(o.label)}</span>
                    <span className="bg-surface-2 h-2.5 flex-1 overflow-hidden rounded-full">
                      <span className="block h-full rounded-full" style={{ width: `${(n / total) * 100}%`, background: o.body }} />
                    </span>
                    <span className="text-ink-2 w-10 text-end tabular-nums">{fmt.number(n)}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-ink-2 text-sm">{t("No questions yet.")}</p>
          )}
        </Panel>
      </div>
      <p className="text-ink-3 text-xs">
        {t(
          "Answers aren't stored. Questions are kept for 30 days to spot gaps, shown without names. Sensitive conversations (harassment, health, resignations) are counted but their words are never saved.",
        )}
      </p>
    </div>
  );
}
