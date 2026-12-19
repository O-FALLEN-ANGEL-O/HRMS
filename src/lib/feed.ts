import "server-only";
import { and, desc, eq, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb, schema } from "@/db/client";
import type { Audience, Role } from "@/db/schema";
import { isPeopleTeam, type CurrentUser } from "./auth";
import { notify } from "./queries";

const { announcements: posts, postRecipients, employees } = schema;

export type PostKind = (typeof schema.POST_KINDS)[number];

export function parseAudience(raw: string | null | undefined): Audience {
  try {
    const a = JSON.parse(raw ?? "") as Audience;
    return a && typeof a === "object" ? a : { all: true };
  } catch {
    return { all: true };
  }
}

type Person = { id: string; managerId: string | null; departmentId: string | null; officeId: string | null; role: Role; name: string };

export async function activePeople(): Promise<Person[]> {
  const db = await getDb();
  return db
    .select({
      id: employees.id,
      managerId: employees.managerId,
      departmentId: employees.departmentId,
      officeId: employees.officeId,
      role: employees.role,
      name: employees.name,
    })
    .from(employees)
    .where(ne(employees.status, "exited"));
}

/** Everyone below `managerId` in the reporting line. */
export function teamBelow(people: Pick<Person, "id" | "managerId">[], managerId: string) {
  const kids = new Map<string, string[]>();
  for (const p of people) if (p.managerId) kids.set(p.managerId, [...(kids.get(p.managerId) ?? []), p.id]);
  const out = new Set<string>();
  const stack = [...(kids.get(managerId) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    stack.push(...(kids.get(id) ?? []));
  }
  return out;
}

/** The people an audience reaches (never the author). */
export function resolveAudience(people: Person[], aud: Audience, authorId: string) {
  const ids = new Set<string>();
  if (aud.all) people.forEach((p) => ids.add(p.id));
  if (aud.team) teamBelow(people, authorId).forEach((id) => ids.add(id));
  const dep = new Set(aud.departments ?? []);
  const off = new Set(aud.offices ?? []);
  const roles = new Set(aud.roles ?? []);
  const named = new Set(aud.people ?? []);
  for (const p of people) {
    if ((p.departmentId && dep.has(p.departmentId)) || (p.officeId && off.has(p.officeId)) || roles.has(p.role) || named.has(p.id)) ids.add(p.id);
  }
  ids.delete(authorId);
  return [...ids];
}

/**
 * What a person may send to whom:
 *  - HR and admins: anyone, any kind;
 *  - managers: announcements and heads-ups to people in their own team;
 *  - everyone: posts and polls to the whole company or their own department.
 */
export async function checkAudience(user: CurrentUser, kind: PostKind, aud: Audience) {
  if (isPeopleTeam(user)) return null;
  const people = await activePeople();
  const reach = resolveAudience(people, aud, user.id);
  if (kind === "announcement" || kind === "heads_up") {
    if (!user.reportCount) return "Only managers and the People team can send announcements and heads-ups.";
    const team = teamBelow(people, user.id);
    if (aud.all || aud.departments?.length || aud.offices?.length || aud.roles?.length) return "Managers can send these to their own team or to people in it.";
    if (reach.some((id) => !team.has(id))) return "Managers can send these to their own team or to people in it.";
    return null;
  }
  const own = aud.departments?.length === 1 && aud.departments[0] === user.departmentId && !aud.offices?.length && !aud.roles?.length && !aud.people?.length;
  if (!aud.all && !own) return "Posts and polls go to the whole company or your own team's department.";
  return null;
}

/** Send a post: record who it went to and tell them. Safe to call twice. */
export async function deliver(postId: string) {
  const db = await getDb();
  const post = await db.query.announcements.findFirst({ where: eq(posts.id, postId) });
  if (!post || post.delivered) return 0;
  const people = await activePeople();
  const author = people.find((p) => p.id === post.authorId);
  const ids = resolveAudience(people, parseAudience(post.audience), post.authorId);
  await db.update(posts).set({ delivered: true }).where(eq(posts.id, postId));
  for (let i = 0; i < ids.length; i += 50)
    await db
      .insert(postRecipients)
      .values(ids.slice(i, i + 50).map((employeeId) => ({ postId, employeeId })))
      .onConflictDoNothing();
  // Announcements and heads-ups are worth a ping; social posts just appear in the feed.
  if (post.kind === "announcement" || post.kind === "heads_up" || (post.kind === "poll" && !parseAudience(post.audience).all)) {
    const first = (author?.name ?? "HR+").split(" ")[0]!;
    const title =
      post.kind === "heads_up"
        ? "{name} sent you a heads-up: {title}"
        : post.kind === "poll"
          ? "{name} wants your vote: {title}"
          : post.requiresAck
            ? "{name} posted {title}. Please read and acknowledge."
            : "{name} posted {title}";
    for (const id of ids) await notify(id, title, { name: first, title: post.title || post.body.slice(0, 60) }, `/feed/${postId}`, { forceEmail: post.urgent });
  }
  return ids.length;
}

/** Scheduled posts whose time has come go out on the next request. */
export async function publishDue() {
  const db = await getDb();
  const due = await db
    .select({ id: posts.id })
    .from(posts)
    .where(and(eq(posts.delivered, false), lte(posts.publishAt, new Date().toISOString())))
    .limit(5);
  for (const d of due) await deliver(d.id);
  return due.length;
}

/** Posts this person can see: sent to everyone, sent to them, or theirs. */
export function visibleTo(user: CurrentUser) {
  const now = new Date().toISOString();
  return and(
    or(
      eq(posts.authorId, user.id),
      and(
        eq(posts.delivered, true),
        or(
          sql`json_extract(${posts.audience}, '$.all') = 1`,
          sql`exists (select 1 from post_recipients r where r.post_id = ${posts.id} and r.employee_id = ${user.id})`,
        ),
        or(isNull(posts.expiresAt), sql`${posts.expiresAt} >= ${now.slice(0, 10)}`),
      ),
    ),
  );
}

/** Unread posts and acknowledgements still owed, for the Feed badge. */
export async function feedBadge(user: CurrentUser) {
  const db = await getDb();
  const [row] = await db
    .select({
      unread: sql<number>`sum(case when ${postRecipients.readAt} is null then 1 else 0 end)`,
      ack: sql<number>`sum(case when ${posts.requiresAck} = 1 and ${postRecipients.ackAt} is null then 1 else 0 end)`,
    })
    .from(postRecipients)
    .innerJoin(posts, eq(postRecipients.postId, posts.id))
    .where(and(eq(postRecipients.employeeId, user.id), or(isNull(posts.expiresAt), sql`${posts.expiresAt} >= ${new Date().toISOString().slice(0, 10)}`)));
  return { unread: Number(row?.unread ?? 0), ack: Number(row?.ack ?? 0) };
}

/** Latest posts someone can see (home page). */
export async function latestPosts(user: CurrentUser, limit = 3) {
  const db = await getDb();
  return db
    .select({ a: posts, name: employees.name })
    .from(posts)
    .innerJoin(employees, eq(posts.authorId, employees.id))
    .where(and(visibleTo(user), inArray(posts.kind, ["announcement", "heads_up"])))
    .orderBy(desc(posts.pinned), desc(posts.createdAt))
    .limit(limit);
}

/** @Name mentions in text, matched against active people's full names. */
export async function mentionsIn(text: string) {
  if (!text.includes("@")) return [];
  const people = await activePeople();
  return people.filter((p) => text.includes(`@${p.name}`)).map((p) => p.id);
}

export type FeedCard = Awaited<ReturnType<typeof loadCards>>[number];

/** Everything a feed card needs, for a set of posts, in a handful of queries. */
export async function loadCards(user: CurrentUser, opts: { kind?: PostKind; id?: string; limit?: number; offset?: number } = {}) {
  const db = await getDb();
  const rows = await db
    .select({ a: posts, name: employees.name, hue: employees.hue, title: employees.title })
    .from(posts)
    .innerJoin(employees, eq(posts.authorId, employees.id))
    .where(and(visibleTo(user), opts.kind ? eq(posts.kind, opts.kind) : undefined, opts.id ? eq(posts.id, opts.id) : undefined))
    .orderBy(desc(posts.pinned), desc(sql`coalesce(${posts.publishAt}, ${posts.createdAt})`))
    .limit(opts.limit ?? 25)
    .offset(opts.offset ?? 0);
  const ids = rows.map((r) => r.a.id);
  if (!ids.length) return [];
  const author = alias(employees, "c_author");
  const [reactions, comments, options, votes, media, recips] = await Promise.all([
    db.select().from(schema.postReactions).where(inArray(schema.postReactions.postId, ids)),
    db
      .select({ c: schema.postComments, name: author.name, hue: author.hue })
      .from(schema.postComments)
      .innerJoin(author, eq(schema.postComments.authorId, author.id))
      .where(inArray(schema.postComments.postId, ids))
      .orderBy(schema.postComments.createdAt),
    db.select().from(schema.pollOptions).where(inArray(schema.pollOptions.postId, ids)).orderBy(schema.pollOptions.idx),
    db.select().from(schema.pollVotes).where(inArray(schema.pollVotes.postId, ids)),
    db
      .select({ id: schema.postMedia.id, postId: schema.postMedia.postId, w: schema.postMedia.width, h: schema.postMedia.height })
      .from(schema.postMedia)
      .where(inArray(schema.postMedia.postId, ids)),
    db.select().from(postRecipients).where(inArray(postRecipients.postId, ids)),
  ]);
  const people = isPeopleTeam(user);
  return rows.map(({ a, name, hue, title }) => {
    const mineR = reactions.filter((r) => r.postId === a.id);
    const counts: Record<string, number> = {};
    for (const r of mineR) counts[r.emoji] = (counts[r.emoji] ?? 0) + 1;
    const rc = recips.filter((r) => r.postId === a.id);
    const me = rc.find((r) => r.employeeId === user.id) ?? null;
    const own = a.authorId === user.id;
    const opts = options.filter((o) => o.postId === a.id);
    const v = votes.filter((x) => x.postId === a.id);
    return {
      post: a,
      viewerId: user.id,
      author: { id: a.authorId, name, hue, title },
      audience: parseAudience(a.audience),
      scheduled: !a.delivered,
      reactions: { counts, mine: mineR.filter((r) => r.employeeId === user.id).map((r) => r.emoji) },
      comments: comments.filter((c) => c.c.postId === a.id),
      poll: opts.length
        ? {
            options: opts.map((o) => ({ id: o.id, label: o.label, votes: v.filter((x) => x.optionId === o.id).length })),
            mine: v.find((x) => x.employeeId === user.id)?.optionId ?? null,
            total: v.length,
          }
        : null,
      media: media.find((m) => m.postId === a.id) ?? null,
      me: me ? { read: !!me.readAt, acked: !!me.ackAt } : null,
      // Delivery numbers: for the author and the People team only.
      stats: own || people ? { total: rc.length, read: rc.filter((r) => r.readAt).length, acked: rc.filter((r) => r.ackAt).length } : null,
      can: { delete: own || people, pin: people, remind: (own || people) && rc.length > 0 },
    };
  });
}

/** This week's birthdays, work anniversaries and new joiners, and which ones this person already wished. */
export async function celebrations(user: CurrentUser, today: string, days = 7) {
  const db = await getDb();
  const [people, sent] = await Promise.all([
    db
      .select({
        id: employees.id,
        name: employees.name,
        hue: employees.hue,
        title: employees.title,
        birthday: employees.birthday,
        joinedOn: employees.joinedOn,
      })
      .from(employees)
      .where(ne(employees.status, "exited")),
    db
      .select({ toId: schema.wishes.toId, kind: schema.wishes.kind })
      .from(schema.wishes)
      .where(and(eq(schema.wishes.fromId, user.id), eq(schema.wishes.year, Number(today.slice(0, 4))))),
  ]);
  const md = (d: string) => d.slice(5, 10);
  const window = Array.from({ length: days }, (_, i) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
  const inWindow = (mmdd: string) => window.find((d) => md(d) === mmdd);
  const wished = (id: string, kind: string) => sent.some((s) => s.toId === id && s.kind === kind);
  const out: {
    id: string;
    name: string;
    hue: number;
    title: string;
    kind: "birthday" | "anniversary" | "welcome";
    on: string;
    years?: number;
    sent: boolean;
  }[] = [];
  for (const p of people) {
    if (p.birthday) {
      const on = inWindow(md(p.birthday));
      if (on) out.push({ ...p, kind: "birthday", on, sent: wished(p.id, "birthday") });
    }
    const on = inWindow(md(p.joinedOn));
    const years = on ? Number(on.slice(0, 4)) - Number(p.joinedOn.slice(0, 4)) : 0;
    if (on && years >= 1) out.push({ ...p, kind: "anniversary", on, years, sent: wished(p.id, "anniversary") });
    const since = (Date.parse(today) - Date.parse(p.joinedOn)) / 86_400_000;
    if (since >= 0 && since <= 14) out.push({ ...p, kind: "welcome", on: p.joinedOn, sent: wished(p.id, "welcome") });
  }
  return out.filter((c) => c.id !== user.id).sort((a, b) => (a.kind === "welcome" ? 1 : 0) - (b.kind === "welcome" ? 1 : 0) || a.on.localeCompare(b.on));
}
