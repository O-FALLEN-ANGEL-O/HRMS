import { notFound } from "next/navigation";
import Link from "@/components/link";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireUser } from "@/lib/auth";
import { getFmt } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import { loadCards, publishDue } from "@/lib/feed";
import { Avatar, Panel, Pill } from "@/components/ui";
import { MarkRead } from "../post-ui";
import { PostCard } from "../post-card";

export const metadata = { title: "Post" };

/** One post with all its comments; for its author and HR, who has read and acknowledged it. */
export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  await publishDue();
  const [card] = await loadCards(user, { id, limit: 1 });
  if (!card) notFound();
  const [t, fmt, db] = await Promise.all([getT(), getFmt(), getDb()]);
  const report = card.stats
    ? await db
        .select({ r: schema.postRecipients, name: schema.employees.name, hue: schema.employees.hue, title: schema.employees.title })
        .from(schema.postRecipients)
        .innerJoin(schema.employees, eq(schema.postRecipients.employeeId, schema.employees.id))
        .where(eq(schema.postRecipients.postId, id))
        .orderBy(schema.employees.name)
    : [];
  const pending = report.filter((r) => (card.post.requiresAck ? !r.r.ackAt : !r.r.readAt));
  const done = report.filter((r) => !(card.post.requiresAck ? !r.r.ackAt : !r.r.readAt));

  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3">
        <Link href="/feed" className="text-ink-3 hover:text-ink text-sm">
          {t("Back to the feed")}
        </Link>
        <MarkRead ids={card.me && !card.me.read ? [id] : []} />
        <PostCard card={card} full />
      </div>
      {card.stats ? (
        <Panel title={card.post.requiresAck ? t("Acknowledgements") : t("Who has seen it")} bodyClassName="p-0">
          <p className="text-ink-2 border-line border-b px-5 py-3 text-sm">
            {card.post.requiresAck
              ? t("{done} of {total} acknowledged", { done: done.length, total: report.length })
              : t("{done} of {total} have seen it", { done: done.length, total: report.length })}
          </p>
          <ul className="divide-line max-h-[60vh] divide-y overflow-y-auto">
            {[...pending, ...done].map(({ r, name, hue, title }) => {
              const ok = card.post.requiresAck ? r.ackAt : r.readAt;
              return (
                <li key={r.employeeId} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <Avatar name={name} hue={hue} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{name}</span>
                    <span className="text-ink-3 block truncate text-xs">{title}</span>
                  </span>
                  {ok ? (
                    <span className="text-ink-3 text-xs">{fmt.timeAgo(ok)}</span>
                  ) : (
                    <Pill t="warn">{card.post.requiresAck ? t("Not yet") : t("Unseen")}</Pill>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
