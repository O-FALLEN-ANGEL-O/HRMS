import { Suspense } from "react";
import Link from "@/components/link";
import { desc, eq, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb, schema } from "@/db/client";
import { requireUser, isPeopleTeam } from "@/lib/auth";
import { getFmt, getOrg } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { Avatar, PageHeader, Panel } from "@/components/ui";
import { celebrations, loadCards, publishDue, teamBelow, type PostKind } from "@/lib/feed";
import { GiveKudos } from "./client";
import { Composer } from "./composer";
import { MarkRead, WishButton } from "./post-ui";
import { PostCard } from "./post-card";

export const metadata = { title: "Feed" };

const fromE = alias(schema.employees, "k_from");
const toE = alias(schema.employees, "k_to");
const VALUE_LABEL: Record<string, string> = { ownership: "Ownership", craft: "Craft", kindness: "Kindness", customers: "Customers" };
const TABS: [string, string, PostKind | undefined][] = [
  ["all", "Everything", undefined],
  ["announcement", "Announcements", "announcement"],
  ["post", "Posts", "post"],
  ["poll", "Polls", "poll"],
  ["heads_up", "Heads-ups", "heads_up"],
];

export default async function FeedPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  await publishDue();
  const [t, fmt, org, db] = await Promise.all([getT(), getFmt(), getOrg(), getDb()]);
  const tab = TABS.find(([k]) => k === sp.tab) ?? TABS[0]!;
  const page = Math.max(1, Math.min(50, Number(sp.page) || 1));
  const [cards, kudos, everyone, departments, celebrating] = await Promise.all([
    loadCards(user, { kind: tab[2], limit: 20 * page }),
    db
      .select({ k: schema.kudos, from: fromE.name, to: toE.name, toHue: toE.hue, toId: toE.id })
      .from(schema.kudos)
      .innerJoin(fromE, eq(schema.kudos.fromId, fromE.id))
      .innerJoin(toE, eq(schema.kudos.toId, toE.id))
      .orderBy(desc(schema.kudos.createdAt))
      .limit(8),
    db
      .select({ id: schema.employees.id, name: schema.employees.name, hue: schema.employees.hue, managerId: schema.employees.managerId })
      .from(schema.employees)
      .where(ne(schema.employees.status, "exited"))
      .orderBy(schema.employees.name),
    db.select({ id: schema.departments.id, name: schema.departments.name }).from(schema.departments).orderBy(schema.departments.name),
    celebrations(user, fmt.today()),
  ]);
  const team = teamBelow(everyone, user.id);
  const unreadIds = cards.filter((c) => c.me && !c.me.read).map((c) => c.post.id);
  const owed = cards.filter((c) => c.post.requiresAck && c.me && !c.me.acked);

  return (
    <>
      <PageHeader
        title={t("Feed")}
        description={t("News, announcements and thanks from around {company}.", { company: org.name })}
        actions={
          <Suspense>
            <GiveKudos people={everyone.filter((p) => p.id !== user.id)} />
          </Suspense>
        }
      />
      <MarkRead ids={unreadIds} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-label={t("Posts")} className="min-w-0 space-y-4">
          <Suspense>
            <Composer
              me={{ name: user.name, hue: user.hue, departmentId: user.departmentId }}
              people={isPeopleTeam(user)}
              manager={team.size > 0}
              departments={departments}
              offices={org.offices.map((o) => ({ id: o.id, name: o.name }))}
              everyone={everyone.filter((p) => p.id !== user.id).map((p) => ({ id: p.id, name: p.name, hue: p.hue, inTeam: team.has(p.id) }))}
            />
          </Suspense>
          {owed.length ? (
            <p className="bg-marigold-soft text-marigold-ink rounded-xl px-4 py-2.5 text-sm" role="status">
              {owed.length === 1 ? t("1 announcement needs your acknowledgement.") : t("{n} announcements need your acknowledgement.", { n: owed.length })}
            </p>
          ) : null}
          <nav aria-label={t("Filter the feed")} className="flex [scrollbar-width:none] gap-1 overflow-x-auto">
            {TABS.map(([k, label]) => (
              <Link
                key={k}
                href={k === "all" ? "/feed" : `/feed?tab=${k}`}
                aria-current={tab[0] === k ? "page" : undefined}
                className={`shrink-0 rounded-full px-3 py-1.5 text-sm whitespace-nowrap ${tab[0] === k ? "bg-ink text-paper font-medium" : "text-ink-2 hover:text-ink"}`}
              >
                {t(label)}
              </Link>
            ))}
          </nav>
          {cards.length ? (
            cards.map((c) => <PostCard key={c.post.id} card={c} />)
          ) : (
            <div className="panel text-ink-2 p-8 text-center text-sm">{t("Nothing here yet. Share the first post.")}</div>
          )}
          {cards.length >= 20 * page ? (
            <div className="flex justify-center">
              <Link
                className="link text-sm"
                href={`/feed?${new URLSearchParams({ ...(tab[0] !== "all" ? { tab: tab[0] } : {}), page: String(page + 1) })}`}
                scroll={false}
              >
                {t("Show older posts")}
              </Link>
            </div>
          ) : null}
        </section>

        <aside className="min-w-0 space-y-6">
          <Panel title={t("Celebrations this week")} bodyClassName="p-0">
            {celebrating.length ? (
              <ul className="divide-line divide-y">
                {celebrating.map((c) => (
                  <li key={`${c.id}-${c.kind}`} className="flex items-center gap-3 px-4 py-3">
                    <Avatar name={c.name} hue={c.hue} size={36} />
                    <div className="min-w-0 flex-1 text-sm">
                      <Link href={`/people/${c.id}`} className="block truncate font-medium hover:underline">
                        {c.name}
                      </Link>
                      <p className="text-ink-3 truncate text-xs">
                        {c.kind === "birthday"
                          ? c.on === fmt.today()
                            ? t("Birthday today")
                            : t("Birthday {date}", { date: fmt.date(c.on, { day: "numeric", month: "short" }) })
                          : c.kind === "anniversary"
                            ? t("{n} years at {company}", { n: c.years ?? 1, company: org.name })
                            : t("Joined {date}", { date: fmt.date(c.on, { day: "numeric", month: "short" }) })}
                      </p>
                    </div>
                    <Suspense>
                      <WishButton to={c.id} name={c.name} kind={c.kind} sent={c.sent} />
                    </Suspense>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-2 px-5 py-4 text-sm">{t("No birthdays, anniversaries or new joiners this week.")}</p>
            )}
          </Panel>
          <Panel title={t("Kudos")} bodyClassName="p-0">
            <ul className="divide-line divide-y">
              {kudos.map((k) => (
                <li key={k.k.id} className="flex gap-3 px-4 py-3">
                  <Avatar name={k.to} hue={k.toHue} size={32} />
                  <div className="min-w-0 text-sm">
                    <p>
                      <span className="font-medium">{k.from.split(" ")[0]}</span> <span className="text-ink-3">{t("to")}</span>{" "}
                      <span className="font-medium">{k.to}</span>
                    </p>
                    <p className="mt-0.5">{k.k.message}</p>
                    <p className="text-ink-3 mt-1 text-xs">
                      {t(VALUE_LABEL[k.k.value] ?? k.k.value)}, {fmt.timeAgo(k.k.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </aside>
      </div>
    </>
  );
}
