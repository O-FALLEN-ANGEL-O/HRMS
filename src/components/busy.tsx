"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { paletteFor } from "@/lib/error3d/engine";
import { mountScene } from "@/lib/error3d/mount";
import { useT } from "@/lib/i18n/client";

/** True once `on` has stayed true for `ms`. Quick actions never flash a loader. */
export function useDelayed(on: boolean, ms: number) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) {
      setLate(false);
      return;
    }
    const id = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(id);
  }, [on, ms]);
  return late;
}

/** The team orbiting in 3D: HR+'s loading mark. Still with reduced motion. */
export function TeamLoader({ size = 96 }: { size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scheme = document.documentElement.dataset.scheme;
    const dark = document.documentElement.classList.contains("dark");
    const pal = paletteFor(scheme);
    // On light pages the orbits are drawn in ink, not white.
    const c = mountScene(
      el,
      "loader",
      dark ? pal : { ...pal, accent: getComputedStyle(document.documentElement).getPropertyValue("--marigold").trim() || pal.accent },
      reduced,
      {
        transparent: true,
        ink: dark ? "#ffffff" : "#18203a",
      },
    );
    return () => c.destroy();
  }, []);
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }} aria-hidden>
      <canvas ref={ref} />
    </span>
  );
}

const STEPS = ["Checking the details", "Doing the maths", "Saving it for everyone", "Almost there"];

/** Messages that move along while something slow runs, so it never looks stuck. */
function useSteps(steps: string[], every = 2200) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((n) => Math.min(n + 1, steps.length - 1)), every);
    return () => clearInterval(id);
  }, [steps, every]);
  return steps[i]!;
}

/**
 * A floating "still working" card for actions that take more than a moment.
 * Sits above the phone tab bar; announced politely to screen readers.
 */
export function BusyPill({ label, steps = STEPS }: { label?: string; steps?: string[] }) {
  const t = useT();
  const step = useSteps(steps);
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(
    <motion.div
      role="status"
      aria-live="polite"
      initial={reduced ? false : { y: 24, opacity: 0, scale: 0.96 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ y: 24, opacity: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 30 }}
      className="border-line bg-surface/95 fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[60] mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-3 rounded-full border py-1.5 ps-1.5 pe-5 shadow-[0_18px_40px_-18px_rgb(0_0_0/0.45)] backdrop-blur-xl lg:bottom-8"
    >
      <TeamLoader size={44} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{label ?? t("Still working")}</span>
        <AnimatePresence mode="wait">
          <motion.span
            key={step}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="text-ink-3 block truncate text-xs"
          >
            {t(step)}…
          </motion.span>
        </AnimatePresence>
      </span>
    </motion.div>,
    document.body,
  );
}

/** Shows a BusyPill only when `pending` lasts longer than `after` ms. */
export function SlowBusy({ pending, label, steps, after = 1200 }: { pending: boolean; label?: string; steps?: string[]; after?: number }) {
  const late = useDelayed(pending, after);
  return <AnimatePresence>{late ? <BusyPill key="busy" label={label} steps={steps} /> : null}</AnimatePresence>;
}

/**
 * For page loads that drag on: after a beat, the skeleton gets the orbiting
 * team and a line that moves along. Quick loads only ever show the skeleton.
 */
export function SlowRoute() {
  const t = useT();
  const late = useDelayed(true, 900);
  const step = useSteps(["Gathering your team", "Fetching the latest", "Lining things up", "Nearly there"], 1800);
  if (!late) return null;
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      className="pointer-events-none fixed inset-x-0 top-[38%] z-30 flex justify-center lg:ps-[248px]"
    >
      <div className="border-line bg-surface/90 flex items-center gap-3 rounded-2xl border px-4 py-3 shadow-[0_24px_60px_-28px_rgb(0_0_0/0.5)] backdrop-blur-xl">
        <TeamLoader size={56} />
        <span className="text-sm font-medium" aria-live="polite">
          {t(step)}…
        </span>
      </div>
    </motion.div>
  );
}
