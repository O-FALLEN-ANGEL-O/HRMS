"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellRing, Cake, Check, MessageCircle, MoreHorizontal, Pin, PinOff, Trash2 } from "lucide-react";
import { acknowledge, addComment, deleteComment, deletePost, markFeedRead, react, remindPending, sendWish, togglePin, vote } from "@/app/actions/feed";
import { FormDialog } from "@/components/form-dialog";
import { Avatar, Button, Field, SubmitButton } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

const EMOJI = ["👍", "❤️", "🎉", "👏", "💡", "😂"] as const;

/** Marks the posts on screen as read, once. */
export function MarkRead({ ids }: { ids: string[] }) {
  useEffect(() => {
    if (ids.length) void markFeedRead(ids);
  }, [ids]);
  return null;
}

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, quiet = false) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else if (!quiet && r.message) toast.success(r.message);
      router.refresh();
    });
  return { pending, go };
}

export function Reactions({ postId, counts, mine }: { postId: string; counts: Record<string, number>; mine: string[] }) {
  const t = useT();
  const { go } = useAct();
  const [state, apply] = useOptimistic({ counts, mine }, (s, emoji: string) => {
    const has = s.mine.includes(emoji);
    return {
      counts: { ...s.counts, [emoji]: Math.max(0, (s.counts[emoji] ?? 0) + (has ? -1 : 1)) },
      mine: has ? s.mine.filter((e) => e !== emoji) : [...s.mine, emoji],
    };
  });
  const [open, setOpen] = useState(false);
  const used = EMOJI.filter((e) => (state.counts[e] ?? 0) > 0);
  const tap = (e: string) => {
    setOpen(false);
    go(async () => {
      apply(e);
      return react(postId, e);
    }, true);
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {used.map((e) => (
        <button
          key={e}
          type="button"
          onClick={() => tap(e)}
          aria-pressed={state.mine.includes(e)}
          className={cn(
            "tabular inline-flex h-7 items-center gap-1 rounded-full border px-2 text-xs transition-colors",
            state.mine.includes(e) ? "border-marigold bg-marigold-soft" : "border-line hover:border-line-strong",
          )}
        >
          <span aria-hidden>{e}</span> {state.counts[e]}
          <span className="sr-only">{t("reactions")}</span>
        </button>
      ))}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="border-line text-ink-3 hover:text-ink inline-flex h-7 items-center rounded-full border px-2 text-xs"
          aria-expanded={open}
          aria-label={t("Add a reaction")}
        >
          +
          <span aria-hidden className="ms-0.5">
            🙂
          </span>
        </button>
        {open ? (
          <div className="bg-surface border-line absolute start-0 bottom-9 z-10 flex gap-0.5 rounded-full border p-1 shadow-lg">
            {EMOJI.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => tap(e)}
                className="hover:bg-surface-2 grid size-8 place-items-center rounded-full text-lg transition-transform hover:scale-125"
              >
                {e}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function CommentBox({ postId }: { postId: string }) {
  const t = useT();
  const router = useRouter();
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        const fd = new FormData();
        fd.set("postId", postId);
        fd.set("body", text);
        start(async () => {
          const r = await addComment(null, fd);
          if (!r.ok) toast.error(r.error);
          else {
            setText("");
            router.refresh();
          }
        });
      }}
    >
      <label htmlFor={`cm-${postId}`} className="sr-only">
        {t("Write a comment")}
      </label>
      <input
        id={`cm-${postId}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("Write a comment…")}
        maxLength={1000}
        className="field h-9 flex-1 rounded-full"
      />
      <Button type="submit" size="sm" variant="ghost" disabled={pending || !text.trim()}>
        <MessageCircle aria-hidden /> {t("Reply")}
      </Button>
    </form>
  );
}

export function RemoveComment({ id }: { id: string }) {
  const t = useT();
  const { go, pending } = useAct();
  return (
    <button type="button" disabled={pending} onClick={() => go(() => deleteComment(id))} className="text-ink-3 hover:text-ink text-xs">
      {t("Remove")}
    </button>
  );
}

export function Poll({
  postId,
  options,
  mine,
  total,
}: {
  postId: string;
  options: { id: string; label: string; votes: number }[];
  mine: string | null;
  total: number;
}) {
  const t = useT();
  const { go, pending } = useAct();
  const voted = !!mine;
  return (
    <ul className="space-y-2" aria-label={t("Poll options")}>
      {options.map((o) => {
        const pct = total ? Math.round((o.votes / total) * 100) : 0;
        return (
          <li key={o.id}>
            <button
              type="button"
              disabled={pending}
              onClick={() => go(() => vote(postId, o.id), true)}
              aria-pressed={mine === o.id}
              className={cn(
                "relative w-full overflow-hidden rounded-lg border px-3 py-2.5 text-start text-sm transition-colors",
                mine === o.id ? "border-ink" : "border-line hover:border-line-strong",
              )}
            >
              {voted ? (
                <span className="bg-marigold-soft absolute inset-y-0 start-0 transition-[width] duration-500" style={{ width: `${pct}%` }} aria-hidden />
              ) : null}
              <span className="relative flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  {mine === o.id ? <Check className="size-4" aria-hidden /> : null}
                  {o.label}
                </span>
                {voted ? <span className="tabular text-ink-2">{pct}%</span> : null}
              </span>
            </button>
          </li>
        );
      })}
      <li className="text-ink-3 text-xs">
        {voted ? t("{n} votes · tap another option to change your vote", { n: total }) : t("{n} votes so far", { n: total })}
      </li>
    </ul>
  );
}

export function Acknowledge({ postId, done }: { postId: string; done: boolean }) {
  const t = useT();
  const { go, pending } = useAct();
  if (done)
    return (
      <span className="text-good inline-flex items-center gap-1 text-sm">
        <Check className="size-4" aria-hidden /> {t("You acknowledged this")}
      </span>
    );
  return (
    <Button variant="accent" size="sm" disabled={pending} onClick={() => go(() => acknowledge(postId))}>
      <Check aria-hidden /> {t("I've read and understood")}
    </Button>
  );
}

export function PostMenu({
  postId,
  canPin,
  pinned,
  canDelete,
  canRemind,
}: {
  postId: string;
  canPin: boolean;
  pinned: boolean;
  canDelete: boolean;
  canRemind: boolean;
}) {
  const t = useT();
  const { go, pending } = useAct();
  const [open, setOpen] = useState(false);
  if (!canPin && !canDelete && !canRemind) return null;
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="text-ink-3 hover:text-ink rounded-md p-1"
        aria-label={t("Post options")}
        aria-expanded={open}
      >
        <MoreHorizontal className="size-5" aria-hidden />
      </button>
      {open ? (
        <div className="bg-surface border-line absolute end-0 top-8 z-10 w-52 rounded-xl border p-1 text-sm shadow-lg" onMouseLeave={() => setOpen(false)}>
          {canRemind ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => go(() => remindPending(postId))}
              className="hover:bg-surface-2 flex w-full items-center gap-2 rounded-lg px-3 py-2"
            >
              <BellRing className="size-4" aria-hidden /> {t("Remind who hasn't seen it")}
            </button>
          ) : null}
          {canPin ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => go(() => togglePin(postId))}
              className="hover:bg-surface-2 flex w-full items-center gap-2 rounded-lg px-3 py-2"
            >
              {pinned ? <PinOff className="size-4" aria-hidden /> : <Pin className="size-4" aria-hidden />} {pinned ? t("Unpin") : t("Pin to top")}
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => go(() => deletePost(postId))}
              className="hover:bg-surface-2 text-bad flex w-full items-center gap-2 rounded-lg px-3 py-2"
            >
              <Trash2 className="size-4" aria-hidden /> {t("Remove post")}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function WishButton({ to, name, kind, sent }: { to: string; name: string; kind: "birthday" | "anniversary" | "welcome"; sent: boolean }) {
  const t = useT();
  const first = name.split(" ")[0]!;
  if (sent)
    return (
      <span className="text-good inline-flex items-center gap-1 text-xs">
        <Check className="size-3.5" aria-hidden /> {t("Sent")}
      </span>
    );
  const suggestion =
    kind === "birthday"
      ? t("Happy birthday, {name}! Have a great day.", { name: first })
      : kind === "anniversary"
        ? t("Congratulations on your work anniversary, {name}. Thank you for everything.", { name: first })
        : t("Welcome to the team, {name}! Shout if you need anything.", { name: first });
  return (
    <FormDialog
      title={
        kind === "birthday"
          ? t("Wish {name} a happy birthday", { name: first })
          : kind === "anniversary"
            ? t("Congratulate {name}", { name: first })
            : t("Welcome {name}", { name: first })
      }
      action={sendWish}
      trigger={
        <Button size="sm" variant="outline">
          <Cake aria-hidden /> {kind === "welcome" ? t("Welcome") : t("Wish")}
        </Button>
      }
    >
      {() => (
        <>
          <input type="hidden" name="toId" value={to} />
          <input type="hidden" name="kind" value={kind} />
          <Field label={t("Your message")} htmlFor={`w-${to}`}>
            <textarea id={`w-${to}`} name="message" className="field min-h-24" defaultValue={suggestion} required minLength={2} maxLength={300} />
          </Field>
          <div className="flex justify-end">
            <SubmitButton variant="accent" pendingLabel={t("Sending")}>
              {t("Send")}
            </SubmitButton>
          </div>
        </>
      )}
    </FormDialog>
  );
}
