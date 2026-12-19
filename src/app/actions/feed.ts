"use server";

import { throttle } from "@/lib/ratelimit";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import type { Audience } from "@/db/schema";
import { assert, isPeopleTeam, requireUser } from "@/lib/auth";
import { checkAudience, deliver, mentionsIn, visibleTo } from "@/lib/feed";
import { audit, notify } from "@/lib/queries";
import { formObject, run, UserError } from "@/lib/action";
import { newId } from "@/lib/utils";

const { announcements: posts, postRecipients, postReactions, postComments, pollOptions, pollVotes, postMedia, wishes, employees } = schema;

const REACTIONS = ["👍", "❤️", "🎉", "👏", "💡", "😂"] as const;

const audienceSchema = z.object({
  all: z.boolean().optional(),
  team: z.boolean().optional(),
  departments: z.array(z.string()).max(50).optional(),
  offices: z.array(z.string()).max(50).optional(),
  roles: z
    .array(z.enum(["admin", "hr", "manager", "employee", "recruiter"]))
    .max(5)
    .optional(),
  people: z.array(z.string()).max(500).optional(),
});

const postSchema = z.object({
  kind: z.enum(["post", "announcement", "poll", "heads_up"]),
  title: z.string().trim().max(120).default(""),
  body: z.string().trim().max(5000).default(""),
  audience: z.string().max(20000),
  pinned: z.literal("on").optional(),
  requiresAck: z.literal("on").optional(),
  urgent: z.literal("on").optional(),
  noComments: z.literal("on").optional(),
  publishAt: z.string().max(40).optional(),
  expiresAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  options: z.string().max(4000).optional(),
  image: z.string().max(900_000).optional(),
  tz: z.string().max(60).optional(),
});

async function visiblePost(postId: string) {
  const user = await requireUser();
  const db = await getDb();
  const [post] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, postId), visibleTo(user)))
    .limit(1);
  return { user, db, post };
}

export async function createPost(_: unknown, fd: FormData) {
  return run<{ id: string }>(async (t) => {
    const user = await requireUser();
    await throttle("slow", "createPost", user.id);
    const v = postSchema.parse(formObject(fd));
    let aud: Audience;
    try {
      aud = audienceSchema.parse(JSON.parse(v.audience));
    } catch {
      throw new UserError(t("Choose who it's for."));
    }
    if (!aud.all && !aud.team && !aud.departments?.length && !aud.offices?.length && !aud.roles?.length && !aud.people?.length)
      throw new UserError(t("Choose who it's for."));
    if (v.kind === "heads_up") aud = { people: aud.people ?? [], ...(aud.team ? { team: true } : {}) };
    const why = await checkAudience(user, v.kind, aud);
    if (why) throw new UserError(t(why));
    if ((v.kind === "announcement" || v.kind === "heads_up" || v.kind === "poll") && v.title.length < 3) throw new UserError(t("Add a title."));
    if (v.kind !== "poll" && v.body.length < 2 && !v.image) throw new UserError(t("Write something first."));
    const opts =
      v.kind === "poll"
        ? (v.options ?? "")
            .split("\n")
            .map((o) => o.trim())
            .filter(Boolean)
            .slice(0, 8)
        : [];
    if (v.kind === "poll" && opts.length < 2) throw new UserError(t("A poll needs at least two options."));
    if (v.image && !/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v.image)) throw new UserError(t("That photo couldn't be read."));
    let publishAt: string | null = null;
    if (v.publishAt) {
      const d = new Date(v.publishAt);
      if (Number.isNaN(d.getTime())) throw new UserError(t("Pick a valid time to publish."));
      if (d.getTime() > Date.now() + 60_000) publishAt = d.toISOString();
    }
    const people = isPeopleTeam(user);
    const db = await getDb();
    const id = newId("post");
    if (v.pinned && people) await db.update(posts).set({ pinned: false });
    await db.insert(posts).values({
      id,
      authorId: user.id,
      kind: v.kind,
      title: v.title,
      body: v.body,
      pinned: !!v.pinned && people,
      audience: JSON.stringify(aud),
      requiresAck: !!v.requiresAck && (v.kind === "announcement" || v.kind === "heads_up"),
      urgent: !!v.urgent && people,
      allowComments: !v.noComments && v.kind !== "heads_up",
      publishAt,
      expiresAt: v.expiresAt || null,
      delivered: false,
    });
    if (opts.length) await db.insert(pollOptions).values(opts.map((label, idx) => ({ id: newId("opt"), postId: id, label, idx })));
    if (v.image) {
      const dim = (fd.get("imageSize") as string | null)?.split("x").map(Number) ?? [0, 0];
      await db
        .insert(postMedia)
        .values({ id: newId("med"), postId: id, mime: v.image.slice(5, v.image.indexOf(";")), data: v.image, width: dim[0] || 0, height: dim[1] || 0 });
    }
    const sent = publishAt ? 0 : await deliver(id);
    if (!publishAt)
      for (const m of await mentionsIn(`${v.title} ${v.body}`))
        if (m !== user.id) await notify(m, "{name} mentioned you in a post", { name: user.name.split(" ")[0]! }, `/feed/${id}`);
    await audit(user.id, `feed.${v.kind}`, "post", id, { sent, scheduled: publishAt });
    revalidatePath("/feed");
    revalidatePath("/home");
    return {
      id,
      message: publishAt
        ? t("Scheduled. It goes out at the chosen time.")
        : v.kind === "post" || v.kind === "poll"
          ? t("Posted.")
          : t("Sent to {n} people.", { n: sent }),
    };
  });
}

export async function deletePost(postId: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const post = await db.query.announcements.findFirst({ where: eq(posts.id, postId) });
    if (!post) throw new UserError(t("Not found."));
    assert(post.authorId === user.id || isPeopleTeam(user), t("Only the author or the People team can remove this."));
    await db.batch([
      db.delete(postRecipients).where(eq(postRecipients.postId, postId)),
      db.delete(postReactions).where(eq(postReactions.postId, postId)),
      db.delete(postComments).where(eq(postComments.postId, postId)),
      db.delete(pollVotes).where(eq(pollVotes.postId, postId)),
      db.delete(pollOptions).where(eq(pollOptions.postId, postId)),
      db.delete(postMedia).where(eq(postMedia.postId, postId)),
      db.delete(posts).where(eq(posts.id, postId)),
    ]);
    await audit(user.id, "feed.delete", "post", postId);
    revalidatePath("/feed");
    return { message: t("Removed.") };
  });
}

export async function togglePin(postId: string) {
  return run(async (t) => {
    const user = await requireUser();
    assert(isPeopleTeam(user), t("Only the People team pins posts."));
    const db = await getDb();
    const post = await db.query.announcements.findFirst({ where: eq(posts.id, postId) });
    if (!post) throw new UserError(t("Not found."));
    if (!post.pinned) await db.update(posts).set({ pinned: false });
    await db.update(posts).set({ pinned: !post.pinned }).where(eq(posts.id, postId));
    revalidatePath("/feed");
    return { message: post.pinned ? t("Unpinned.") : t("Pinned to the top.") };
  });
}

export async function react(postId: string, emoji: string) {
  return run(async (t) => {
    if (!(REACTIONS as readonly string[]).includes(emoji)) throw new UserError(t("Not a reaction."));
    const { user, db, post } = await visiblePost(postId);
    await throttle("fast", "react", user.id);
    if (!post) throw new UserError(t("Not found."));
    const mine = await db.query.postReactions.findFirst({
      where: and(eq(postReactions.postId, postId), eq(postReactions.employeeId, user.id), eq(postReactions.emoji, emoji)),
    });
    if (mine)
      await db.delete(postReactions).where(and(eq(postReactions.postId, postId), eq(postReactions.employeeId, user.id), eq(postReactions.emoji, emoji)));
    else await db.insert(postReactions).values({ postId, employeeId: user.id, emoji });
    revalidatePath("/feed");
    return { message: "" };
  });
}

export async function addComment(_: unknown, fd: FormData) {
  return run(async (t) => {
    const v = z.object({ postId: z.string(), body: z.string().trim().min(1, "Write a comment.").max(1000) }).parse(formObject(fd));
    const { user, db, post } = await visiblePost(v.postId);
    await throttle("fast", "addComment", user.id);
    if (!post) throw new UserError(t("Not found."));
    if (!post.allowComments) throw new UserError(t("Comments are off for this post."));
    await db.insert(postComments).values({ id: newId("cmt"), postId: post.id, authorId: user.id, body: v.body });
    const first = user.name.split(" ")[0]!;
    if (post.authorId !== user.id) await notify(post.authorId, "{name} commented on your post", { name: first }, `/feed/${post.id}`);
    for (const m of await mentionsIn(v.body))
      if (m !== user.id && m !== post.authorId) await notify(m, "{name} mentioned you in a comment", { name: first }, `/feed/${post.id}`);
    revalidatePath("/feed");
    revalidatePath(`/feed/${post.id}`);
    return { message: t("Comment added.") };
  });
}

export async function deleteComment(id: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const c = await db.query.postComments.findFirst({ where: eq(postComments.id, id) });
    if (!c) throw new UserError(t("Not found."));
    const post = await db.query.announcements.findFirst({ where: eq(posts.id, c.postId) });
    assert(c.authorId === user.id || post?.authorId === user.id || isPeopleTeam(user), t("You can't remove this comment."));
    await db.delete(postComments).where(eq(postComments.id, id));
    revalidatePath("/feed");
    return { message: t("Comment removed.") };
  });
}

export async function vote(postId: string, optionId: string) {
  return run(async (t) => {
    const { user, db, post } = await visiblePost(postId);
    await throttle("fast", "vote", user.id);
    if (!post || post.kind !== "poll") throw new UserError(t("Not found."));
    const opt = await db.query.pollOptions.findFirst({ where: and(eq(pollOptions.id, optionId), eq(pollOptions.postId, postId)) });
    if (!opt) throw new UserError(t("Not an option."));
    await db.delete(pollVotes).where(and(eq(pollVotes.postId, postId), eq(pollVotes.employeeId, user.id)));
    await db.insert(pollVotes).values({ postId, optionId, employeeId: user.id });
    revalidatePath("/feed");
    return { message: t("Vote saved.") };
  });
}

export async function acknowledge(postId: string) {
  return run(async (t) => {
    const user = await requireUser();
    const db = await getDb();
    const now = new Date().toISOString();
    await db
      .update(postRecipients)
      .set({ ackAt: now, readAt: now })
      .where(and(eq(postRecipients.postId, postId), eq(postRecipients.employeeId, user.id), isNull(postRecipients.ackAt)));
    await audit(user.id, "feed.acknowledge", "post", postId);
    revalidatePath("/feed");
    revalidatePath("/home");
    return { message: t("Thanks. Marked as read and understood.") };
  });
}

/** Nudge everyone who hasn't read (or acknowledged) a post yet. Author or People team. */
export async function remindPending(postId: string) {
  return run(async (t) => {
    const user = await requireUser();
    await throttle("slow", "remindPending", user.id);
    const db = await getDb();
    const post = await db.query.announcements.findFirst({ where: eq(posts.id, postId) });
    if (!post) throw new UserError(t("Not found."));
    assert(post.authorId === user.id || isPeopleTeam(user), t("Only the author or the People team can send reminders."));
    const pending = await db
      .select({ id: postRecipients.employeeId })
      .from(postRecipients)
      .where(and(eq(postRecipients.postId, postId), post.requiresAck ? isNull(postRecipients.ackAt) : isNull(postRecipients.readAt)));
    for (const p of pending)
      await notify(p.id, post.requiresAck ? "Reminder: please read and acknowledge {title}" : "Reminder: {title}", { title: post.title }, `/feed/${postId}`, {
        forceEmail: post.urgent,
      });
    await audit(user.id, "feed.remind", "post", postId, { n: pending.length });
    return { message: t("Reminded {n} people.", { n: pending.length }) };
  });
}

/** Marks everything this person has seen in the feed as read. */
export async function markFeedRead(postIds: string[]) {
  const user = await requireUser();
  if (!postIds.length) return;
  const db = await getDb();
  await db
    .update(postRecipients)
    .set({ readAt: new Date().toISOString() })
    .where(and(eq(postRecipients.employeeId, user.id), inArray(postRecipients.postId, postIds.slice(0, 200)), isNull(postRecipients.readAt)));
}

const wishSchema = z.object({
  toId: z.string(),
  kind: z.enum(["birthday", "anniversary", "welcome"]),
  message: z.string().trim().min(2, "Write a few words.").max(300),
});

export async function sendWish(_: unknown, fd: FormData) {
  return run(async (t) => {
    const user = await requireUser();
    await throttle("fast", "sendWish", user.id);
    const v = wishSchema.parse(formObject(fd));
    if (v.toId === user.id) throw new UserError(t("That's you!"));
    const db = await getDb();
    const to = await db.query.employees.findFirst({ where: and(eq(employees.id, v.toId), ne(employees.status, "exited")) });
    if (!to) throw new UserError(t("Employee not found."));
    const year = new Date().getUTCFullYear();
    const inserted = await db
      .insert(wishes)
      .values({ id: newId("wish"), fromId: user.id, toId: to.id, kind: v.kind, year, message: v.message })
      .onConflictDoNothing()
      .returning({ id: wishes.id });
    if (!inserted.length) throw new UserError(t("You've already sent {name} your wishes.", { name: to.name.split(" ")[0]! }));
    const title =
      v.kind === "birthday"
        ? "{name} wished you a happy birthday"
        : v.kind === "anniversary"
          ? "{name} congratulated you on your work anniversary"
          : "{name} welcomed you to the team";
    await notify(to.id, title, { name: user.name.split(" ")[0]! }, "/feed?tab=wishes");
    revalidatePath("/feed");
    return { message: t("Sent to {name}.", { name: to.name.split(" ")[0]! }) };
  });
}
