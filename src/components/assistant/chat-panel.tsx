"use client";

import Link from "@/components/link";
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Check, Copy, Maximize2, Mic, MicOff, RotateCcw, Square, ThumbsDown, ThumbsUp, UserRound, Volume2, X } from "lucide-react";
import { toast } from "sonner";
import { assistantIntro, handoffToPerson, rateAnswer } from "@/app/actions/assistant";
import { useLang, useT } from "@/lib/i18n/client";
import type { Persona } from "@/lib/assistant/intents";
import { cn } from "@/lib/utils";
import { Mascot, OUTFITS, type Mood } from "./mascot";

type Source = { label: string; href: string };
type Action = { label: string; href: string };
export type Msg = {
  role: "user" | "assistant";
  content: string;
  logId?: string;
  sources?: Source[];
  actions?: Action[];
  followups?: string[];
  source?: string;
  answered?: boolean;
  handoff?: "normal" | "private";
  rating?: 1 | -1;
  error?: boolean;
  streaming?: boolean;
};

const SPEECH: Record<string, string> = { en: "en-IN", hi: "hi-IN", ar: "ar-AE", es: "es-ES", fr: "fr-FR" };

type Intro = { persona: Persona; nudges: Source[]; suggestions: string[] };

/* Tiny, safe markdown: paragraphs, "- " and "1. " lists, **bold**. No HTML is ever injected. */
function Rich({ text }: { text: string }) {
  const blocks: { list?: "ul" | "ol"; lines: string[] }[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const ul = /^\s*[-*•]\s+/.test(line);
    const ol = /^\s*\d+[.)]\s+/.test(line);
    const kind = ul ? "ul" : ol ? "ol" : undefined;
    const last = blocks[blocks.length - 1];
    if (!line.trim()) {
      blocks.push({ lines: [] });
      continue;
    }
    const content = line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "");
    if (last && last.list === kind && (kind || last.lines.length)) last.lines.push(content);
    else blocks.push({ list: kind, lines: [content] });
  }
  const inline = (s: string) =>
    s
      .split(/(\*\*[^*]+\*\*)/g)
      .map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>));
  return (
    <div className="space-y-2">
      {blocks
        .filter((b) => b.lines.length)
        .map((b, i) =>
          b.list === "ul" ? (
            <ul key={i} className="list-disc space-y-1 ps-5">
              {b.lines.map((l, j) => (
                <li key={j}>{inline(l)}</li>
              ))}
            </ul>
          ) : b.list === "ol" ? (
            <ol key={i} className="list-decimal space-y-1 ps-5">
              {b.lines.map((l, j) => (
                <li key={j}>{inline(l)}</li>
              ))}
            </ol>
          ) : (
            <p key={i}>{inline(b.lines.join(" "))}</p>
          ),
        )}
    </div>
  );
}

type SpeechRec = {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
};

export function ChatPanel({
  userId,
  firstName,
  persona: initialPersona,
  variant,
  onClose,
  onMood,
}: {
  userId: string;
  firstName: string;
  persona: Persona;
  variant: "popup" | "page";
  onClose?: () => void;
  onMood?: (m: Mood) => void;
}) {
  const t = useT();
  const lang = useLang();
  const page = usePathname();
  const key = `pip:${userId}`;
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [mood, setMoodState] = useState<Mood>("wave");
  const [intro, setIntro] = useState<Intro | null>(null);
  const [listening, setListening] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const rec = useRef<SpeechRec | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const persona = intro?.persona ?? initialPersona;
  const outfit = OUTFITS[persona];

  const setMood = useCallback(
    (m: Mood) => {
      setMoodState(m);
      onMood?.(m);
    },
    [onMood],
  );

  // Restore this tab's conversation.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(key);
      if (saved) setMessages((JSON.parse(saved) as Msg[]).map((m) => ({ ...m, streaming: false })));
    } catch {}
    const id = setTimeout(() => setMood("idle"), 1400);
    inputRef.current?.focus();
    return () => clearTimeout(id);
  }, [key, setMood]);

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(messages.slice(-30)));
    } catch {}
  }, [key, messages]);

  useEffect(() => {
    assistantIntro(page).then((r) => r.ok && r.data && setIntro(r.data));
  }, [page]);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  const patchLast = (fn: (m: Msg) => Msg) => setMessages((ms) => ms.map((m, i) => (i === ms.length - 1 ? fn(m) : m)));

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const history = messages.filter((m) => !m.error).map(({ role, content }) => ({ role, content }));
    setMessages((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "", streaming: true }]);
    setInput("");
    setBusy(true);
    setMood("thinking");
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, history: history.slice(-12), page }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(err?.error ?? t("Something went wrong. Try again in a moment."));
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const ev = chunk.match(/^event: (.+)$/m)?.[1];
          const data = JSON.parse(chunk.match(/^data: (.+)$/m)?.[1] ?? "{}");
          if (ev === "meta") {
            patchLast((m) => ({ ...m, logId: data.logId, actions: data.actions, followups: data.followups, handoff: data.handoff }));
            if (data.handoff === "private") setMood("concerned");
          } else if (ev === "delta") {
            setMood("talking");
            patchLast((m) => ({ ...m, content: m.content + data.text }));
          } else if (ev === "done") {
            patchLast((m) => ({ ...m, sources: data.sources, source: data.source, answered: data.answered, streaming: false }));
          } else if (ev === "error") {
            throw new Error(data.message);
          }
        }
      }
      patchLast((m) => ({ ...m, streaming: false, content: m.content.trim() || t("I couldn't answer that.") }));
    } catch (err) {
      if ((err as Error).name === "AbortError") patchLast((m) => ({ ...m, streaming: false, content: m.content || t("Stopped.") }));
      else patchLast((m) => ({ ...m, streaming: false, error: true, content: (err as Error).message }));
      setMood("idle");
    } finally {
      setBusy(false);
      abort.current = null;
      setTimeout(() => setMood("idle"), 300);
      inputRef.current?.focus();
    }
  };

  const retry = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    setMessages((ms) => ms.slice(0, -2));
    setTimeout(() => send(lastUser.content), 0);
  };

  const rate = async (idx: number, r: 1 | -1) => {
    const m = messages[idx];
    if (!m?.logId) return;
    setMessages((ms) => ms.map((x, i) => (i === idx ? { ...x, rating: r } : x)));
    if (r === 1) {
      setMood("happy");
      setTimeout(() => setMood("idle"), 900);
    }
    await rateAnswer(m.logId, r);
  };

  const handoff = async (priv: boolean) => {
    const transcript = messages.filter((m) => !m.error && m.content).map(({ role, content }) => ({ role, content }));
    if (!transcript.some((m) => m.role === "user")) return;
    const r = await handoffToPerson({ transcript, private: priv });
    if (r.ok) {
      toast.success(r.message);
      setMessages((ms) => [
        ...ms,
        {
          role: "assistant",
          content: t("I've passed this to your People team as ticket #{number}. They'll reply in the helpdesk.", { number: r.data!.number }),
          actions: [{ label: t("Open ticket"), href: `/helpdesk/${r.data!.id}` }],
        },
      ]);
    } else toast.error(r.error);
  };

  const speak = (text: string) => {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/\*\*/g, ""));
      u.lang = SPEECH[lang] ?? "en-US";
      speechSynthesis.speak(u);
    } catch {}
  };

  const [canListen, setCanListen] = useState(false);
  useEffect(() => setCanListen("SpeechRecognition" in window || "webkitSpeechRecognition" in window), []);
  const toggleMic = () => {
    if (listening) return rec.current?.stop();
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = SPEECH[lang] ?? "en-US";
    r.interimResults = true;
    r.onresult = (e) => setInput(Array.from(e.results, (x) => x[0]!.transcript).join(""));
    r.onend = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  };

  const newChat = () => {
    abort.current?.abort();
    setMessages([]);
    setMood("wave");
    setTimeout(() => setMood("idle"), 1300);
  };

  const suggestions = intro?.suggestions ?? [];
  const last = messages[messages.length - 1];

  return (
    <div className={cn("flex min-h-0 flex-col", variant === "popup" ? "h-full" : "min-h-[calc(100dvh-10rem)]")}>
      {/* header */}
      <div className={cn("border-line flex items-center gap-3 border-b px-4 py-3", variant === "page" && "rounded-t-[16px]")}>
        <div className="grid size-11 shrink-0 place-items-center rounded-full" style={{ background: `${outfit.body}1f` }}>
          <Mascot persona={persona} mood={mood} size={40} follow={false} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display leading-tight font-semibold">Pip</p>
          <p className="text-ink-3 truncate text-xs">
            {busy ? t("Thinking…") : t("Your HR+ assistant")} ·{" "}
            <span className="font-medium" style={{ color: outfit.body }}>
              {t(outfit.label)}
            </span>
          </p>
        </div>
        {messages.length ? (
          <button onClick={newChat} className="text-ink-2 hover:bg-surface-2 rounded-lg p-2" title={t("New chat")} aria-label={t("New chat")}>
            <RotateCcw className="size-4" />
          </button>
        ) : null}
        {variant === "popup" ? (
          <>
            <Link
              href="/assistant"
              onClick={onClose}
              className="text-ink-2 hover:bg-surface-2 hidden rounded-lg p-2 sm:block"
              title={t("Open full screen")}
              aria-label={t("Open full screen")}
            >
              <Maximize2 className="size-4" />
            </Link>
            <button onClick={onClose} className="text-ink-2 hover:bg-surface-2 rounded-lg p-2" aria-label={t("Close")}>
              <X className="size-4" />
            </button>
          </>
        ) : null}
      </div>

      {/* messages */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
        {messages.length === 0 ? (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            <p className="font-display text-xl">{t("Hi {name}! What can I help with?", { name: firstName })}</p>
            <p className="text-ink-2 mt-1 text-sm">
              {t("I know your leave, shifts, pay, documents and your company's policies, and how everything in HR+ works.")}
            </p>
            {intro?.nudges.length ? (
              <div className="mt-4 space-y-1.5">
                <p className="text-ink-3 text-xs font-medium tracking-wide uppercase">{t("Waiting for you")}</p>
                {intro.nudges.map((n) => (
                  <Link
                    key={n.label}
                    href={n.href}
                    onClick={variant === "popup" ? onClose : undefined}
                    className="bg-marigold-soft text-marigold-ink flex items-center justify-between rounded-[10px] px-3 py-2 text-sm font-medium hover:brightness-95"
                  >
                    {n.label} <span aria-hidden>→</span>
                  </Link>
                ))}
              </div>
            ) : null}
            <p className="text-ink-3 mt-5 mb-2 text-xs font-medium tracking-wide uppercase">{t("Try asking")}</p>
            <ul className="flex flex-col gap-2">
              {(suggestions.length ? suggestions : [t("How many leave days do I have left?")]).map((s, i) => (
                <motion.li key={s} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}>
                  <button
                    onClick={() => send(s)}
                    className="border-line bg-surface hover:border-line-strong hover:bg-surface-2 w-full rounded-[12px] border px-3 py-2 text-start text-sm"
                  >
                    {s}
                  </button>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        ) : (
          <ol className="space-y-4">
            <AnimatePresence initial={false}>
              {messages.map((m, i) => (
                <motion.li
                  key={i}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className={cn("flex flex-col", m.role === "user" ? "items-end" : "items-start")}
                >
                  <div
                    className={cn(
                      "max-w-[88%] rounded-[16px] px-3.5 py-2.5 text-[0.94rem] leading-relaxed",
                      m.role === "user"
                        ? "bg-ink text-paper rounded-ee-[6px]"
                        : m.error
                          ? "bg-rose-soft text-rose rounded-es-[6px]"
                          : "bg-surface-2 rounded-es-[6px]",
                    )}
                  >
                    {m.role === "assistant" && m.streaming && !m.content ? (
                      <span className="flex gap-1 py-1.5" aria-label={t("Thinking")}>
                        {[0, 1, 2].map((d) => (
                          <motion.span
                            key={d}
                            className="bg-ink-3 size-2 rounded-full"
                            animate={{ y: [0, -4, 0] }}
                            transition={{ repeat: Infinity, duration: 0.8, delay: d * 0.12 }}
                          />
                        ))}
                      </span>
                    ) : m.role === "assistant" ? (
                      <>
                        <Rich text={m.content} />
                        {m.streaming ? <span className="bg-ink-2 ms-0.5 inline-block h-4 w-1.5 animate-pulse align-text-bottom" /> : null}
                      </>
                    ) : (
                      <p className="whitespace-pre-line">{m.content}</p>
                    )}
                  </div>

                  {m.role === "assistant" && !m.streaming ? (
                    <div className="mt-1.5 flex max-w-[88%] flex-col items-start gap-2">
                      {m.sources?.length ? (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="text-ink-3">{t("From")}:</span>
                          {m.sources.map((s) => (
                            <Link
                              key={s.label}
                              href={s.href}
                              onClick={variant === "popup" ? onClose : undefined}
                              className="border-line hover:bg-surface-2 rounded-full border px-2 py-0.5"
                            >
                              {s.label}
                            </Link>
                          ))}
                        </div>
                      ) : null}
                      {m.actions?.length || m.handoff === "private" || m.answered === false ? (
                        <div className="flex flex-wrap gap-1.5">
                          {m.handoff === "private" ? (
                            <button onClick={() => handoff(true)} className="bg-rose rounded-full px-3 py-1.5 text-xs font-semibold text-white">
                              {t("Talk to a person privately")}
                            </button>
                          ) : m.answered === false ? (
                            <button onClick={() => handoff(false)} className="bg-ink text-paper rounded-full px-3 py-1.5 text-xs font-semibold">
                              {t("Talk to a person")}
                            </button>
                          ) : null}
                          {m.actions?.map((a) => (
                            <Link
                              key={a.href}
                              href={a.href}
                              onClick={variant === "popup" ? onClose : undefined}
                              className="rounded-full px-3 py-1.5 text-xs font-semibold text-white"
                              style={{ background: outfit.body }}
                            >
                              {a.label} →
                            </Link>
                          ))}
                        </div>
                      ) : null}
                      {m.error ? (
                        <button onClick={retry} className="text-ink-2 hover:text-ink flex items-center gap-1 text-xs">
                          <RotateCcw className="size-3.5" /> {t("Try again")}
                        </button>
                      ) : m.logId ? (
                        <div className="text-ink-3 flex items-center gap-0.5">
                          <IconBtn
                            label={copied === i ? t("Copied") : t("Copy")}
                            onClick={() => navigator.clipboard?.writeText(m.content).then(() => (setCopied(i), setTimeout(() => setCopied(null), 1200)))}
                          >
                            {copied === i ? <Check /> : <Copy />}
                          </IconBtn>
                          <IconBtn label={t("Read aloud")} onClick={() => speak(m.content)}>
                            <Volume2 />
                          </IconBtn>
                          <IconBtn label={t("Helpful")} active={m.rating === 1} onClick={() => rate(i, 1)}>
                            <ThumbsUp />
                          </IconBtn>
                          <IconBtn label={t("Not helpful")} active={m.rating === -1} onClick={() => rate(i, -1)}>
                            <ThumbsDown />
                          </IconBtn>
                          {m.source === "rules" ? <span className="ms-1 text-[11px]">{t("Quick answer (AI offline)")}</span> : null}
                        </div>
                      ) : null}
                      {m.rating === -1 && i === messages.length - 1 ? (
                        <button onClick={() => handoff(false)} className="text-ink-2 hover:text-ink flex items-center gap-1 text-xs underline">
                          <UserRound className="size-3.5" /> {t("Not right? Send this to a person")}
                        </button>
                      ) : null}
                      {i === messages.length - 1 && m.followups?.length ? (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {m.followups.map((f) => (
                            <button key={f} onClick={() => send(f)} className="border-line hover:bg-surface-2 rounded-full border px-2.5 py-1 text-xs">
                              {f}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </motion.li>
              ))}
            </AnimatePresence>
            <div ref={end} />
          </ol>
        )}
      </div>

      {/* composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="border-line border-t p-3"
      >
        <div className="border-line bg-surface focus-within:border-line-strong flex items-end gap-1.5 rounded-[14px] border p-1.5">
          <label htmlFor={`ask-${variant}`} className="sr-only">
            {t("Ask Pip")}
          </label>
          <textarea
            id={`ask-${variant}`}
            ref={inputRef}
            rows={1}
            value={input}
            maxLength={600}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder={listening ? t("Listening…") : t("Ask about leave, pay, shifts, how to…")}
            className="placeholder:text-ink-3 max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-[0.94rem] outline-none"
          />
          {canListen ? (
            <button
              type="button"
              onClick={toggleMic}
              className={cn("grid size-9 shrink-0 place-items-center rounded-[10px]", listening ? "bg-rose text-white" : "text-ink-2 hover:bg-surface-2")}
              aria-label={listening ? t("Stop listening") : t("Speak")}
              aria-pressed={listening}
            >
              {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
            </button>
          ) : null}
          {busy ? (
            <button
              type="button"
              onClick={() => abort.current?.abort()}
              className="bg-ink text-paper grid size-9 shrink-0 place-items-center rounded-[10px]"
              aria-label={t("Stop")}
            >
              <Square className="size-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="grid size-9 shrink-0 place-items-center rounded-[10px] text-white disabled:opacity-40"
              style={{ background: outfit.body }}
              aria-label={t("Send")}
            >
              <ArrowUp className="size-4" />
            </button>
          )}
        </div>
        <div className="text-ink-3 mt-1.5 flex items-center justify-between gap-2 px-1 text-[11px]">
          <span>{t("Pip can be wrong. Check important things with HR.")}</span>
          {messages.some((m) => m.role === "user") && last && !busy ? (
            <button type="button" onClick={() => handoff(false)} className="hover:text-ink shrink-0 underline">
              {t("Talk to a person")}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}

function IconBtn({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn("hover:bg-surface-2 hover:text-ink rounded-md p-1.5 [&_svg]:size-3.5", active && "text-ink bg-surface-2")}
    >
      {children}
    </button>
  );
}
