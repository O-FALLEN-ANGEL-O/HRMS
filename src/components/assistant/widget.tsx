"use client";

import Link from "@/components/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { assistantIntro } from "@/app/actions/assistant";
import { useT } from "@/lib/i18n/client";
import type { Persona } from "@/lib/assistant/intents";
import dynamic from "next/dynamic";
import { TeamLoader } from "@/components/busy";

// The chat panel (and the markdown/answer code behind it) only downloads when someone opens Pip.
const ChatPanel = dynamic(() => import("./chat-panel").then((m) => m.ChatPanel), {
  ssr: false,
  loading: () => (
    <div className="grid h-full min-h-64 place-items-center" aria-busy="true">
      <TeamLoader size={56} />
    </div>
  ),
});
import { Mascot, OUTFITS, type Mood } from "./mascot";

const HIDDEN_KEY = "pip:hidden";
const GREETED_KEY = "pip:greeted";

/** Pip floating in the corner of every page: says hello once per visit, opens a chat panel, Ctrl/⌘+J toggles it. */
export function AssistantWidget({ userId, firstName, persona }: { userId: string; firstName: string; persona: Persona }) {
  const t = useT();
  const page = usePathname();
  const [open, setOpen] = useState(false);
  const [mood, setMood] = useState<Mood>("idle");
  const [bubble, setBubble] = useState<{ text: string; href?: string; link?: string } | null>(null);
  const [nudges, setNudges] = useState(0);
  const [hidden, setHidden] = useState(false);
  const outfit = OUTFITS[persona];

  useEffect(() => {
    try {
      setHidden(localStorage.getItem(HIDDEN_KEY) === "1");
    } catch {}
  }, []);

  // Say hello once per browser session, mentioning the first thing waiting.
  useEffect(() => {
    let greeted = false;
    try {
      greeted = sessionStorage.getItem(GREETED_KEY) === "1";
    } catch {}
    const timer = setTimeout(async () => {
      const r = await assistantIntro(page);
      if (!r.ok || !r.data) return;
      setNudges(r.data.nudges.length);
      if (greeted) return;
      try {
        sessionStorage.setItem(GREETED_KEY, "1");
      } catch {}
      const first = r.data.nudges[0];
      setMood("wave");
      setBubble({
        text: first ? t("Hi {name}! Heads up:", { name: firstName }) : t("Hi {name}! Ask me anything about HR+.", { name: firstName }),
        href: first?.href,
        link: first?.label,
      });
      setTimeout(() => setMood("idle"), 1400);
      setTimeout(() => setBubble(null), 9000);
    }, 1500);
    return () => clearTimeout(timer);
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setHidden(false);
        setOpen((o) => !o);
        setBubble(null);
      } else if (e.key === "Escape" && open) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => setOpen(false), [page]);

  // The phone tab bar opens Pip from its centre button.
  useEffect(() => {
    const onToggle = () => {
      setOpen((o) => !o);
      setBubble(null);
    };
    window.addEventListener("pip:toggle", onToggle);
    return () => window.removeEventListener("pip:toggle", onToggle);
  }, []);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("pip:state", { detail: { open, nudges } }));
  }, [open, nudges]);

  if (page.startsWith("/assistant")) return null;

  const hide = () => {
    setHidden(true);
    setBubble(null);
    try {
      localStorage.setItem(HIDDEN_KEY, "1");
    } catch {}
  };
  const show = () => {
    setHidden(false);
    try {
      localStorage.removeItem(HIDDEN_KEY);
    } catch {}
  };

  return (
    <div className="pointer-events-none fixed end-4 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-end lg:end-6 lg:bottom-6 print:hidden">
      <AnimatePresence>
        {open ? (
          <motion.div
            key="panel"
            role="dialog"
            aria-modal="false"
            aria-label={t("Pip, your HR+ assistant")}
            initial={{ opacity: 0, y: 24, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.92 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            style={{ transformOrigin: "bottom right" }}
            className="bg-paper border-line pointer-events-auto fixed inset-0 z-50 overflow-hidden shadow-[0_24px_70px_-20px_rgb(0_0_0/0.45)] sm:static sm:inset-auto sm:mb-3 sm:h-[min(640px,calc(100dvh-8rem))] sm:w-[400px] sm:rounded-[20px] sm:border"
          >
            <ChatPanel userId={userId} firstName={firstName} persona={persona} variant="popup" onClose={() => setOpen(false)} onMood={setMood} />
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {bubble && !open && !hidden ? (
          <motion.div
            key="bubble"
            initial={{ opacity: 0, y: 10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.95 }}
            style={{ transformOrigin: "bottom right" }}
            className="bg-surface border-line pointer-events-auto relative mb-2 max-w-[260px] rounded-[16px] rounded-ee-[4px] border px-3.5 py-2.5 text-sm shadow-lg"
          >
            <button onClick={() => setBubble(null)} className="text-ink-3 hover:text-ink absolute end-1.5 top-1.5 p-1" aria-label={t("Dismiss")}>
              <X className="size-3" />
            </button>
            <p className="pe-4">{bubble.text}</p>
            {bubble.href ? (
              <Link href={bubble.href} onClick={() => setBubble(null)} className="mt-1 block font-semibold" style={{ color: outfit.body }}>
                {bubble.link} →
              </Link>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>

      {hidden ? (
        <button
          onClick={show}
          className="pointer-events-auto grid size-9 place-items-center rounded-full text-white shadow-lg max-lg:hidden"
          style={{ background: outfit.body }}
          aria-label={t("Show Pip")}
          title={t("Show Pip")}
        >
          <span className="text-xs font-bold">Pip</span>
        </button>
      ) : (
        <div className="group pointer-events-auto relative max-lg:hidden">
          <motion.button
            onClick={() => {
              setOpen((o) => !o);
              setBubble(null);
            }}
            onHoverStart={() => !open && setMood("wave")}
            onHoverEnd={() => !open && setMood("idle")}
            whileTap={{ scale: 0.92 }}
            initial={{ scale: 0, rotate: -20 }}
            animate={{ scale: open ? 0.85 : 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 18, delay: 0.3 }}
            className={`bg-surface relative grid size-[72px] place-items-center rounded-full shadow-[0_12px_30px_-8px_rgb(0_0_0/0.35)] ring-2 ${open ? "max-sm:hidden" : ""}`}
            style={{
              ["--tw-ring-color" as string]: `${outfit.body}55`,
              backgroundImage: `radial-gradient(circle at 50% 75%, ${outfit.body}2e, transparent 70%)`,
            }}
            aria-label={open ? t("Close Pip") : t("Ask Pip, your HR+ assistant (Ctrl+J)")}
            aria-expanded={open}
          >
            <Mascot persona={persona} mood={mood} size={58} />
            {nudges && !open ? (
              <span className="bg-rose absolute end-1 top-1 grid size-5 place-items-center rounded-full text-[11px] font-bold text-white ring-2 ring-[var(--paper)]">
                {nudges}
              </span>
            ) : null}
          </motion.button>
          {!open ? (
            <button
              onClick={hide}
              className="bg-surface border-line text-ink-3 hover:text-ink absolute -start-1 -top-1 hidden size-5 place-items-center rounded-full border shadow group-hover:grid"
              aria-label={t("Hide Pip")}
              title={t("Hide Pip (Ctrl+J brings it back)")}
            >
              <X className="size-3" />
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
