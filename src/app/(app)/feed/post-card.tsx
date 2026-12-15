import Link from "@/components/link";
import { BarChart3, BellRing, CalendarClock, Lock, Megaphone, Pin, Users } from "lucide-react";
import { Avatar, Pill } from "@/components/ui";
import { getFmt } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import type { FeedCard } from "@/lib/feed";
import { Acknowledge, CommentBox, Poll, PostMenu, Reactions, RemoveComment } from "./post-ui";

/** Who a post went to, in a few words. */
function audienceText(t: (s: string, v?: Record<string, string | number>) => string, c: FeedCard) {
  const a = c.audience;
  if (c.post.kind === "heads_up") return t("Private · {n} people", { n: a.people?.length ?? 0 });
  if (a.all) return t("Everyone");
  if (a.team) return t("Their team");
  const parts = [
    a.departments?.length ? t("{n} department(s)", { n: a.departments.length }) : "",
    a.offices?.length ? t("{n} office(s)", { n: a.offices.length }) : "",
    a.people?.length ? t("{n} people", { n: a.people.length }) : "",
  ].filter(Boolean);
  return parts.join(", ") || t("Selected people");
}

export async function PostCard({ card: c, full = false }: { card: FeedCard; full?: boolean }) {
  const [t, fmt] = await Promise.all([getT(), getFmt()]);
  const p = c.post;
  const Icon = p.kind === "announcement" ? Megaphone : p.kind === "poll" ? BarChart3 : p.kind === "heads_up" ? BellRing : null;
  const comments = full ? c.comments : c.comments.slice(-2);
  return (
    <article
      className={`panel p-4 sm:p-5 ${p.pinned ? "border-marigold/60" : ""} ${p.kind === "heads_up" ? "border-ink/30" : ""}`}
      aria-labelledby={`post-${p.id}`}
    >
      <header className="mb-3 flex items-start gap-3">
        <Avatar name={c.author.name} hue={c.author.hue} size={40} />
        <div className="min-w-0 flex-1 text-sm">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link href={`/people/${c.author.id}`} className="font-medium hover:underline">
              {c.author.name}
            </Link>
            {Icon ? (
              <span className="text-ink-3 inline-flex items-center gap-1 text-xs">
                <Icon className="size-3.5" aria-hidden />
                {p.kind === "announcement" ? t("Announcement") : p.kind === "poll" ? t("Poll") : t("Heads-up")}
              </span>
            ) : null}
          </p>
          <p className="text-ink-3 flex flex-wrap items-center gap-x-1.5 text-xs">
            <span>{c.scheduled ? t("Scheduled for {time}", { time: fmt.dateTime(p.publishAt!) }) : fmt.timeAgo(p.publishAt ?? p.createdAt)}</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1">
              {p.kind === "heads_up" ? <Lock className="size-3" aria-hidden /> : <Users className="size-3" aria-hidden />}
              {audienceText(t, c)}
            </span>
          </p>
        </div>
        {p.pinned ? (
          <Pill t="warn">
            <Pin className="size-3" aria-hidden /> {t("Pinned")}
          </Pill>
        ) : null}
        {c.scheduled ? (
          <Pill t="info">
            <CalendarClock className="size-3" aria-hidden /> {t("Scheduled")}
          </Pill>
        ) : null}
        <PostMenu postId={p.id} canPin={c.can.pin} pinned={p.pinned} canDelete={c.can.delete} canRemind={c.can.remind} />
      </header>

      {p.title ? (
        <h2 id={`post-${p.id}`} className="text-lg leading-snug sm:text-xl">
          {full ? (
            p.title
          ) : (
            <Link href={`/feed/${p.id}`} className="hover:underline">
              {p.title}
            </Link>
          )}
        </h2>
      ) : (
        <h2 id={`post-${p.id}`} className="sr-only">
          {t("Post by {name}", { name: c.author.name })}
        </h2>
      )}
      {p.body ? <p className="text-ink-2 mt-1.5 text-[0.95rem] leading-relaxed whitespace-pre-line">{p.body}</p> : null}
      {c.media ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/post-media/${c.media.id}`}
          alt=""
          loading="lazy"
          width={c.media.w || undefined}
          height={c.media.h || undefined}
          className="border-line mt-3 max-h-[28rem] w-full rounded-xl border object-cover"
        />
      ) : null}
      {c.poll ? (
        <div className="mt-3">
          <Poll postId={p.id} options={c.poll.options} mine={c.poll.mine} total={c.poll.total} />
        </div>
      ) : null}

      {p.requiresAck && c.me ? (
        <div className="mt-4">
          <Acknowledge postId={p.id} done={c.me.acked} />
        </div>
      ) : null}
      {c.stats && c.stats.total ? (
        <p className="text-ink-3 mt-3 text-xs">
          <Link href={`/feed/${p.id}`} className="hover:text-ink underline-offset-2 hover:underline">
            {t("Seen by {read} of {total}", { read: c.stats.read, total: c.stats.total })}
            {p.requiresAck ? ` · ${t("{n} acknowledged", { n: c.stats.acked })}` : ""}
          </Link>
        </p>
      ) : null}

      <div className="border-line mt-4 border-t pt-3">
        <Reactions postId={p.id} counts={c.reactions.counts} mine={c.reactions.mine} />
      </div>

      {p.allowComments ? (
        <div className="mt-3 space-y-3">
          {!full && c.comments.length > 2 ? (
            <Link href={`/feed/${p.id}`} className="text-ink-3 hover:text-ink block text-xs">
              {t("View all {n} comments", { n: c.comments.length })}
            </Link>
          ) : null}
          {comments.map(({ c: cm, name, hue }) => (
            <div key={cm.id} className="flex gap-2.5">
              <Avatar name={name} hue={hue} size={28} />
              <div className="bg-surface-2 min-w-0 flex-1 rounded-2xl px-3 py-2 text-sm">
                <p className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{name}</span>
                  <span className="text-ink-3 shrink-0 text-xs">{fmt.timeAgo(cm.createdAt)}</span>
                </p>
                <p className="mt-0.5 whitespace-pre-line">{cm.body}</p>
                {c.can.delete || cm.authorId === c.viewerId ? <RemoveComment id={cm.id} /> : null}
              </div>
            </div>
          ))}
          <CommentBox postId={p.id} />
        </div>
      ) : null}
    </article>
  );
}
