"use client";

import { useEffect, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, Monitor, Moon, Palette, Sun } from "lucide-react";
import { Button } from "./ui-base";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Colour schemes. Keep in sync with globals.css and the script in app/layout.tsx. */
export const SCHEMES = [
  { id: "marigold", name: "Marigold", note: "Warm and friendly", swatch: ["#18203a", "#e39b12", "#f5f6f9"] },
  { id: "harbor", name: "Harbor", note: "Calm and corporate", swatch: ["#0f2233", "#1f5fd1", "#f3f6f9"] },
  { id: "grove", name: "Grove", note: "Soft and people-first", swatch: ["#1f4d3a", "#c2562b", "#f6f4ee"] },
] as const;
export type Scheme = (typeof SCHEMES)[number]["id"];
type Mode = "light" | "dark" | "system";

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};

function apply(scheme: Scheme, mode: Mode) {
  const root = document.documentElement;
  const dark = mode === "dark" || (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  root.dataset.scheme = scheme;
  root.classList.toggle("dark", dark);
  const meta = document.querySelector('meta[name="theme-color"]:not([media])') ?? Object.assign(document.createElement("meta"), { name: "theme-color" });
  meta.setAttribute("content", getComputedStyle(root).getPropertyValue("--paper").trim());
  if (!meta.parentNode) document.head.appendChild(meta);
}

/** Repaints with the new theme spreading in a circle from where you clicked. Instant without View Transitions or with reduced motion. */
function wipe(change: () => void, e?: React.MouseEvent) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  const x = e?.clientX ?? innerWidth - 40;
  const y = e?.clientY ?? 40;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  doc
    .startViewTransition(change)
    .ready.then(() =>
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 520, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)", pseudoElement: "::view-transition-new(root)" },
      ),
    )
    .catch(() => {});
}

/** Appearance menu: colour scheme plus light, dark or system mode. Remembered in this browser. */
export function ThemeToggle() {
  const t = useT();
  const [scheme, setScheme] = useState<Scheme>("marigold");
  const [mode, setMode] = useState<Mode>("system");

  useEffect(() => {
    const s = read("hrp-scheme");
    const m = read("hrp-theme");
    if (s && SCHEMES.some((x) => x.id === s)) setScheme(s as Scheme);
    if (m === "light" || m === "dark" || m === "system") setMode(m);
  }, []);

  useEffect(() => {
    if (mode !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => apply(scheme, "system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [scheme, mode]);

  const pickScheme = (s: Scheme, e?: React.MouseEvent) => {
    setScheme(s);
    write("hrp-scheme", s);
    wipe(() => apply(s, mode), e);
  };
  const pickMode = (m: Mode, e?: React.MouseEvent) => {
    setMode(m);
    write("hrp-theme", m);
    wipe(() => apply(scheme, m), e);
  };

  const modes: { id: Mode; label: string; icon: React.ReactNode }[] = [
    { id: "light", label: t("Light"), icon: <Sun /> },
    { id: "dark", label: t("Dark"), icon: <Moon /> },
    { id: "system", label: t("System"), icon: <Monitor /> },
  ];

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("Appearance")}>
          <Palette />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="border-line bg-surface data-[state=open]:animate-in data-[state=open]:fade-in-0 z-50 w-64 rounded-[12px] border p-2 shadow-[var(--shadow)]"
        >
          <p className="text-ink-3 px-1.5 pt-0.5 pb-2 text-xs">{t("Colour scheme")}</p>
          <div className="space-y-1" role="radiogroup" aria-label={t("Colour scheme")}>
            {SCHEMES.map((s) => (
              <button
                key={s.id}
                role="radio"
                aria-checked={scheme === s.id}
                onClick={(e) => pickScheme(s.id, e)}
                className={cn(
                  "hover:bg-surface-2 flex w-full items-center gap-3 rounded-[10px] border px-2.5 py-2 text-start",
                  scheme === s.id ? "border-line-strong bg-surface-2" : "border-transparent",
                )}
              >
                <span className="flex shrink-0 -space-x-1.5" aria-hidden>
                  {s.swatch.map((c, i) => (
                    <span key={i} className="ring-surface size-5 rounded-full ring-2" style={{ background: c }} />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{s.name}</span>
                  <span className="text-ink-3 block text-xs">{t(s.note)}</span>
                </span>
                {scheme === s.id ? <Check className="text-teal size-4" aria-hidden /> : null}
              </button>
            ))}
          </div>
          <p className="text-ink-3 px-1.5 pt-3 pb-2 text-xs">{t("Mode")}</p>
          <div className="bg-surface-2 grid grid-cols-3 gap-1 rounded-[10px] p-1" role="radiogroup" aria-label={t("Mode")}>
            {modes.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={mode === m.id}
                onClick={(e) => pickMode(m.id, e)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-[8px] py-1.5 text-xs font-medium [&_svg]:size-3.5",
                  mode === m.id ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink",
                )}
              >
                {m.icon}
                {m.label}
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
