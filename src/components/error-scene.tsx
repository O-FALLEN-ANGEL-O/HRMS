"use client";

import { motion, useReducedMotion } from "motion/react";
import { Mascot } from "./assistant/mascot";

/**
 * The illustrated, animated top half of the 404 and error pages. Pip looks for
 * the missing page (404) or patches a torn page back together (error). Still
 * frames when the visitor prefers reduced motion.
 */
export function ErrorScene({ kind }: { kind: "404" | "error" }) {
  const still = !!useReducedMotion();
  return (
    <div className="relative mx-auto h-[210px] w-full max-w-[360px] select-none sm:h-[240px]" aria-hidden>
      <Drift still={still} />
      {kind === "404" ? <Lost still={still} /> : <Broken still={still} />}
    </div>
  );
}

/** Loose pages floating behind the scene. */
function Drift({ still }: { still: boolean }) {
  const sheets = [
    { x: "4%", y: "18%", r: -14, d: 0 },
    { x: "80%", y: "8%", r: 12, d: 0.6 },
    { x: "86%", y: "62%", r: -8, d: 1.1 },
    { x: "0%", y: "66%", r: 9, d: 1.6 },
  ];
  return (
    <>
      {sheets.map((s, i) => (
        <motion.div
          key={i}
          className="border-line bg-surface absolute h-12 w-9 rounded-[5px] border shadow-[0_6px_16px_-10px_rgb(0_0_0/0.35)]"
          style={{ left: s.x, top: s.y, rotate: s.r }}
          initial={{ opacity: 0, y: 12 }}
          animate={still ? { opacity: 0.9, y: 0 } : { opacity: 0.9, y: [0, -10, 0], rotate: [s.r, s.r + 6, s.r] }}
          transition={still ? { duration: 0 } : { delay: s.d, duration: 5 + i, repeat: Infinity, ease: "easeInOut" }}
        >
          <span className="bg-line mx-1.5 mt-2.5 block h-[3px] rounded" />
          <span className="bg-line mx-1.5 mt-1.5 block h-[3px] w-4 rounded" />
          <span className="bg-line mx-1.5 mt-1.5 block h-[3px] rounded" />
        </motion.div>
      ))}
    </>
  );
}

function Digit({ children, delay, still }: { children: string; delay: number; still: boolean }) {
  return (
    <motion.span
      className="font-display text-ink inline-block text-[96px] leading-none font-bold tracking-tight sm:text-[120px]"
      initial={still ? false : { y: 60, opacity: 0, rotate: -8 }}
      animate={{ y: 0, opacity: 1, rotate: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 16, delay }}
    >
      {children}
    </motion.span>
  );
}

/** 4 · Pip in a spinning search ring · 4 */
function Lost({ still }: { still: boolean }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center gap-1">
      <Digit delay={0.05} still={still}>
        4
      </Digit>
      <motion.div
        className="relative grid size-[104px] place-items-center sm:size-[128px]"
        initial={still ? false : { scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 220, damping: 14, delay: 0.2 }}
      >
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full">
          <circle cx="50" cy="50" r="42" fill="var(--surface)" stroke="var(--line-strong)" strokeWidth="7" />
          <motion.circle
            cx="50"
            cy="50"
            r="42"
            fill="none"
            stroke="var(--marigold)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray="60 204"
            style={{ originX: "50px", originY: "50px" }}
            animate={still ? undefined : { rotate: 360 }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "linear" }}
          />
        </svg>
        <motion.div animate={still ? undefined : { x: [-6, 6, -6] }} transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}>
          <Mascot persona="employee" mood="thinking" size={72} />
        </motion.div>
        {/* magnifier handle */}
        <span className="bg-ink absolute -end-3 -bottom-3 h-3 w-10 origin-left rotate-45 rounded-full sm:-end-4 sm:-bottom-4" />
      </motion.div>
      <Digit delay={0.35} still={still}>
        4
      </Digit>
    </div>
  );
}

/** A torn page whose halves wobble, with Pip holding the tape. */
function Broken({ still }: { still: boolean }) {
  const half = (side: "l" | "r") => (
    <motion.div
      className="border-line bg-surface absolute top-6 h-[150px] w-[92px] overflow-hidden border shadow-[0_14px_30px_-18px_rgb(0_0_0/0.45)] sm:h-[170px] sm:w-[104px]"
      style={{
        [side === "l" ? "right" : "left"]: "50%",
        borderRadius: side === "l" ? "10px 0 0 10px" : "0 10px 10px 0",
        clipPath:
          side === "l"
            ? "polygon(0 0,100% 0,92% 14%,100% 28%,90% 44%,100% 60%,92% 76%,100% 90%,96% 100%,0 100%)"
            : "polygon(8% 0,100% 0,100% 100%,4% 100%,0 90%,8% 76%,0 60%,10% 44%,0 28%,8% 14%)",
        transformOrigin: side === "l" ? "100% 100%" : "0% 100%",
      }}
      initial={still ? false : { rotate: 0, x: 0 }}
      animate={
        still
          ? { rotate: side === "l" ? -6 : 6, x: side === "l" ? -6 : 6 }
          : { rotate: side === "l" ? [-2, -9, -2] : [2, 9, 2], x: side === "l" ? [-2, -8, -2] : [2, 8, 2] }
      }
      transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
    >
      <div className="space-y-2 p-3">
        <span className="bg-marigold/70 block h-2 w-10 rounded" />
        {[90, 70, 85, 60, 80, 50].map((w, i) => (
          <span key={i} className="bg-line block h-[5px] rounded" style={{ width: `${w}%` }} />
        ))}
      </div>
    </motion.div>
  );
  return (
    <div className="absolute inset-0">
      {half("l")}
      {half("r")}
      {/* sparks */}
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="bg-marigold absolute top-[34%] left-1/2 h-[3px] w-3 rounded-full"
          style={{ rotate: -40 + i * 40 }}
          animate={still ? { opacity: 0 } : { opacity: [0, 1, 0], x: [0, (i - 1) * 26], y: [0, -24 + Math.abs(i - 1) * 8] }}
          transition={{ duration: 1.2, repeat: Infinity, repeatDelay: 1.4, delay: i * 0.08 }}
        />
      ))}
      <motion.div
        className="absolute bottom-0 left-1/2 -translate-x-1/2"
        initial={still ? false : { y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 240, damping: 16, delay: 0.25 }}
      >
        <Mascot persona="employee" mood="concerned" size={84} />
      </motion.div>
    </div>
  );
}
