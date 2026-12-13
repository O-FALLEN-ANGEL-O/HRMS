"use client";

import Link from "@/components/link";
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { Mascot } from "../assistant/mascot";
import { constellation, paletteFor, storm, type Pointer, type Scene } from "./engines";

type Props = {
  kind: "404" | "error";
  /** Small label top left, after "HR+". */
  place: string;
  code: string;
  title: string;
  body: string;
  primary: { label: string; href: string };
  /** For errors: tidy the paper up, then try loading again. */
  retry?: { label: string; onRetry: () => void };
  backLabel: string;
  reference?: string;
};

/**
 * A full-screen, interactive error page. The scene is a canvas behind real,
 * accessible text. With reduced motion it draws one still frame.
 */
export function ErrorWorld({ kind, place, code, title, body, primary, retry, backLabel, reference }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const still = !!useReducedMotion();
  const [tidying, setTidying] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const pal = paletteFor(document.documentElement.dataset.scheme);
    el.parentElement?.style.setProperty("--world-accent", pal.accent);
    el.parentElement?.style.setProperty("background", pal.top);
    const s = (kind === "404" ? constellation : storm)(ctx, pal);
    scene.current = s;
    const pointer: Pointer = { x: 0, y: 0, active: false };
    let raf = 0;
    let last = performance.now();
    let t = 2;

    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = window.innerWidth;
      const h = window.innerHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      s.resize(w, h);
      if (still) s.frame(t, 0, pointer);
    };
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      s.frame(t, dt, pointer);
      raf = requestAnimationFrame(loop);
    };
    const move = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const leave = () => (pointer.active = false);
    const up = (e: PointerEvent) => e.pointerType !== "mouse" && leave();
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !still) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };

    size();
    window.addEventListener("resize", size);
    if (!still) {
      window.addEventListener("pointermove", move, { passive: true });
      window.addEventListener("pointerdown", move, { passive: true });
      window.addEventListener("pointerup", up);
      document.documentElement.addEventListener("pointerleave", leave);
      document.addEventListener("visibilitychange", vis);
      raf = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", size);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
      window.removeEventListener("pointerup", up);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [kind, still]);

  const onRetry = () => {
    if (!retry || tidying) return;
    if (still) return retry.onRetry();
    setTidying(true);
    scene.current?.gather?.();
    setTimeout(() => {
      setTidying(false);
      retry.onRetry();
    }, 900);
  };

  const rise = (i: number) =>
    still
      ? {}
      : {
          initial: { opacity: 0, y: 16, filter: "blur(6px)" },
          animate: { opacity: 1, y: 0, filter: "blur(0px)" },
          transition: { duration: 0.7, delay: 0.25 + i * 0.12, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <div className="fixed inset-0 z-[70] overflow-hidden bg-[#070b1c] text-white" style={{ colorScheme: "dark" }}>
      <canvas ref={canvas} className="absolute inset-0 touch-none" aria-hidden />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-5 pt-[max(1.25rem,env(safe-area-inset-top))] text-[0.68rem] font-medium tracking-[0.28em] uppercase sm:px-10 sm:pt-8">
        <Link href="/" className="pointer-events-auto inline-flex items-center gap-2.5 text-white/80 hover:text-white">
          <svg width="18" height="18" viewBox="0 0 64 64" aria-hidden>
            <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="7" />
            <path d="M32 10a22 22 0 0 1 20.9 15.2" fill="none" stroke="var(--world-accent, #f3b23a)" strokeWidth="7" strokeLinecap="round" />
            <path d="M32 22v20M22 32h20" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
          </svg>
          HR+ <span className="text-white/45">·</span> {place}
        </Link>
        <span className="text-white/50">{code}</span>
      </div>

      <main
        id="main"
        className="pointer-events-none relative flex h-full flex-col items-center justify-center px-6 text-center [text-shadow:0_2px_24px_rgb(0_0_0/0.55)]"
      >
        <motion.p
          {...rise(0)}
          className="font-display leading-none font-extralight tracking-[-0.04em] text-white/95 [text-shadow:0_0_60px_rgb(255_255_255/0.18)]"
          style={{ fontSize: "clamp(6.5rem, 22vw, 13rem)" }}
          aria-hidden
        >
          {kind === "404" ? "404" : "500"}
        </motion.p>
        <motion.h1 {...rise(1)} className="font-display mt-3 text-[clamp(1.5rem,4.4vw,2.4rem)] font-normal tracking-tight">
          {title}
        </motion.h1>
        <motion.p {...rise(2)} className="mt-3 max-w-[38ch] text-sm leading-relaxed text-white/65 sm:text-[0.95rem]">
          {body}
        </motion.p>
        {reference ? (
          <motion.p {...rise(2)} className="mt-2 font-mono text-[0.7rem] text-white/40">
            {reference}
          </motion.p>
        ) : null}
        <motion.div {...rise(3)} className="pointer-events-auto mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
          {retry ? (
            <button
              type="button"
              onClick={onRetry}
              disabled={tidying}
              className="group inline-flex h-11 items-center gap-2.5 border border-white/35 bg-white/[0.04] px-5 text-[0.7rem] font-semibold tracking-[0.24em] uppercase backdrop-blur-sm transition-colors hover:border-white/70 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white disabled:opacity-60"
            >
              {retry.label}
              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </button>
          ) : null}
          <Link
            href={primary.href}
            className={
              retry
                ? "text-[0.7rem] font-semibold tracking-[0.24em] text-white/60 uppercase hover:text-white"
                : "group inline-flex h-11 items-center gap-2.5 border border-white/35 bg-white/[0.04] px-5 text-[0.7rem] font-semibold tracking-[0.24em] uppercase backdrop-blur-sm transition-colors hover:border-white/70 hover:bg-white/10"
            }
          >
            {primary.label}
            {retry ? null : <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />}
          </Link>
          {retry ? null : (
            <button
              type="button"
              onClick={() => (history.length > 1 ? history.back() : (location.href = primary.href))}
              className="text-[0.7rem] font-semibold tracking-[0.24em] text-white/60 uppercase hover:text-white"
            >
              {backLabel}
            </button>
          )}
        </motion.div>
      </main>

      {/* Pip, peeking up from the bottom edge */}
      <motion.div
        className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 sm:right-[12%] sm:left-auto sm:translate-x-0"
        initial={still ? false : { y: 80 }}
        animate={{ y: 18 }}
        transition={{ type: "spring", stiffness: 120, damping: 14, delay: 1.1 }}
        aria-hidden
      >
        <Mascot persona="employee" mood={kind === "404" ? "thinking" : "concerned"} size={92} />
      </motion.div>

      <p className="pointer-events-none absolute bottom-4 left-5 hidden text-[0.65rem] tracking-[0.2em] text-white/35 uppercase sm:left-10 sm:block">
        {kind === "404" ? "Move your pointer through the stars" : "Push the paper around"}
      </p>
    </div>
  );
}
