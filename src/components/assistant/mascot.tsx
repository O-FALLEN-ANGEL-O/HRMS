"use client";

import { useEffect, useId, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { Persona } from "@/lib/assistant/intents";

export type Mood = "idle" | "thinking" | "talking" | "happy" | "wave" | "concerned";

/** Pip wears a different outfit for each role, so people can tell at a glance whose assistant it is. */
export const OUTFITS: Record<Persona, { body: string; dark: string; accent: string; label: string }> = {
  admin: { body: "#4f46e5", dark: "#3730a3", accent: "#fbbf24", label: "Admin" },
  hr: { body: "#e11d74", dark: "#9d174d", accent: "#fde68a", label: "People team" },
  manager: { body: "#0d9488", dark: "#115e59", accent: "#fb923c", label: "Manager" },
  employee: { body: "#f59e0b", dark: "#b45309", accent: "#2563eb", label: "Employee" },
  recruiter: { body: "#7c3aed", dark: "#5b21b6", accent: "#22d3ee", label: "Recruiter" },
};

/**
 * Pip, the HR+ assistant. Pure SVG + motion: floats, blinks, follows the
 * pointer with its eyes, waves hello, pulses its antenna while thinking and
 * moves its mouth while answering. Still when the person prefers less motion.
 */
export function Mascot({ persona, mood = "idle", size = 64, follow = true }: { persona: Persona; mood?: Mood; size?: number; follow?: boolean }) {
  const o = OUTFITS[persona];
  const reduce = useReducedMotion();
  const ref = useRef<SVGSVGElement>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [blink, setBlink] = useState(false);
  const uid = `pip${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  useEffect(() => {
    if (reduce) return;
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(
        () => {
          setBlink(true);
          setTimeout(() => setBlink(false), 140);
          loop();
        },
        2500 + Math.random() * 3000,
      );
    };
    loop();
    return () => clearTimeout(t);
  }, [reduce]);

  useEffect(() => {
    if (reduce || !follow) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height * 0.42);
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, d / 260);
        setLook({ x: (dx / d) * 3.2 * k, y: (dy / d) * 2.6 * k });
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, [reduce, follow]);

  const eyes = mood === "thinking" ? { x: 2, y: -3 } : mood === "concerned" ? { x: 0, y: 1.5 } : look;
  const happy = mood === "happy";
  const still = !!reduce;

  return (
    <motion.svg
      ref={ref}
      viewBox="0 0 120 120"
      width={size}
      height={size}
      aria-hidden
      className="overflow-visible"
      animate={still ? undefined : mood === "happy" ? { y: [0, -8, 0, -4, 0] } : { y: [0, -3, 0] }}
      transition={mood === "happy" ? { duration: 0.7 } : { duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
    >
      <defs>
        <linearGradient id={`${uid}b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={o.body} />
          <stop offset="1" stopColor={o.dark} />
        </linearGradient>
        <linearGradient id={`${uid}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1e293b" />
          <stop offset="1" stopColor="#0b1120" />
        </linearGradient>
        <radialGradient id={`${uid}g`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* shadow */}
      <motion.ellipse
        cx="60"
        cy="114"
        rx="26"
        ry="4"
        fill="#000"
        opacity="0.16"
        animate={still ? undefined : { scaleX: [1, 0.86, 1] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
        style={{ transformOrigin: "60px 114px" }}
      />

      {/* arms */}
      <rect x="24" y="86" width="12" height="20" rx="6" fill={o.dark} transform="rotate(18 30 88)" />
      <motion.g
        style={{ transformOrigin: "88px 88px" }}
        animate={still ? undefined : mood === "wave" ? { rotate: [0, -50, -20, -50, -20, 0] } : { rotate: 0 }}
        transition={{ duration: 1.3, ease: "easeInOut" }}
      >
        <rect x="84" y="86" width="12" height="20" rx="6" fill={o.dark} transform="rotate(-18 90 88)" />
        {persona === "recruiter" ? (
          <g transform="translate(92 98)">
            <circle r="7" fill="none" stroke={o.accent} strokeWidth="3" />
            <path d="M5 5l6 6" stroke={o.accent} strokeWidth="3.5" strokeLinecap="round" />
          </g>
        ) : null}
      </motion.g>

      {/* torso */}
      <rect x="38" y="80" width="44" height="28" rx="12" fill={`url(#${uid}b)`} />
      {persona === "manager" ? <path d="M60 82l-4 5 4 16 4-16z" fill={o.accent} /> : null}
      {persona === "employee" ? (
        <g>
          <path d="M50 80l10 12 10-12" fill="none" stroke={o.accent} strokeWidth="2" />
          <rect x="54" y="91" width="12" height="13" rx="2" fill="#fff" />
          <rect x="56.5" y="94" width="7" height="2" rx="1" fill={o.accent} />
          <rect x="56.5" y="98" width="5" height="2" rx="1" fill="#94a3b8" />
        </g>
      ) : null}
      {persona === "hr" ? <path d="M60 101c-6-4-9-7-9-10a4 4 0 0 1 9-1 4 4 0 0 1 9 1c0 3-3 6-9 10z" fill={o.accent} /> : null}
      {persona === "admin" ? (
        <g transform="translate(60 94)" fill={o.accent}>
          <circle r="5" />
          {[0, 45, 90, 135].map((a) => (
            <rect key={a} x="-1.6" y="-8" width="3.2" height="16" rx="1" transform={`rotate(${a})`} />
          ))}
          <circle r="2.2" fill={o.dark} />
        </g>
      ) : null}

      {/* antenna */}
      <line x1="60" y1="22" x2="60" y2="11" stroke={o.dark} strokeWidth="3" strokeLinecap="round" />
      <motion.circle
        cx="60"
        cy="9"
        r="4.5"
        fill={o.accent}
        animate={still ? undefined : mood === "thinking" ? { scale: [1, 1.5, 1], opacity: [1, 0.6, 1] } : { scale: 1, opacity: 1 }}
        transition={mood === "thinking" ? { duration: 0.8, repeat: Infinity } : { duration: 0.2 }}
        style={{ transformOrigin: "60px 9px" }}
      />

      {/* ears */}
      <rect x="13" y="44" width="10" height="20" rx="5" fill={o.dark} />
      <rect x="97" y="44" width="10" height="20" rx="5" fill={o.dark} />

      {/* head */}
      <rect x="18" y="20" width="84" height="66" rx="30" fill={`url(#${uid}b)`} />
      <rect x="18" y="20" width="84" height="66" rx="30" fill={`url(#${uid}g)`} />

      {persona === "hr" ? (
        <g fill="none" stroke="#1f2937" strokeWidth="4" strokeLinecap="round">
          <path d="M16 54a44 40 0 0 1 88 0" />
          <path d="M18 62c0 12 8 18 20 18" strokeWidth="3" />
          <circle cx="40" cy="80" r="3" fill="#1f2937" />
        </g>
      ) : null}
      {persona === "admin" ? (
        <path d="M30 22l6-12 7 8 6-10 6 10 7-8 4 12z" fill={o.accent} stroke={o.dark} strokeWidth="1.5" strokeLinejoin="round" transform="rotate(-14 44 18)" />
      ) : null}

      {/* face screen */}
      <rect x="29" y="33" width="62" height="42" rx="18" fill={`url(#${uid}s)`} />
      <circle cx="35" cy="64" r="4" fill="#fb7185" opacity="0.45" />
      <circle cx="85" cy="64" r="4" fill="#fb7185" opacity="0.45" />

      {/* eyes */}
      <motion.g animate={{ x: eyes.x, y: eyes.y }} transition={{ type: "spring", stiffness: 260, damping: 18 }}>
        {happy ? (
          <g fill="none" stroke="#67e8f9" strokeWidth="3.5" strokeLinecap="round">
            <path d="M42 54q6-7 12 0" />
            <path d="M66 54q6-7 12 0" />
          </g>
        ) : (
          <g fill="#67e8f9">
            <motion.ellipse
              cx="48"
              cy="52"
              rx="5.5"
              ry="7"
              animate={{ scaleY: blink ? 0.1 : 1 }}
              transition={{ duration: 0.08 }}
              style={{ transformOrigin: "48px 52px" }}
            />
            <motion.ellipse
              cx="72"
              cy="52"
              rx="5.5"
              ry="7"
              animate={{ scaleY: blink ? 0.1 : 1 }}
              transition={{ duration: 0.08 }}
              style={{ transformOrigin: "72px 52px" }}
            />
            <circle cx="50" cy="49" r="1.8" fill="#fff" />
            <circle cx="74" cy="49" r="1.8" fill="#fff" />
          </g>
        )}
        {mood === "concerned" ? (
          <g stroke="#67e8f9" strokeWidth="2.5" strokeLinecap="round">
            <path d="M42 45l10-4" />
            <path d="M78 45l-10-4" />
          </g>
        ) : null}
      </motion.g>

      {/* mouth */}
      {mood === "talking" && !still ? (
        <motion.ellipse
          cx="60"
          cy="66"
          rx="6"
          ry="3.5"
          fill="#67e8f9"
          animate={{ scaleY: [0.4, 1.2, 0.6, 1, 0.4] }}
          transition={{ duration: 0.6, repeat: Infinity }}
          style={{ transformOrigin: "60px 66px" }}
        />
      ) : mood === "concerned" ? (
        <path d="M53 68q7-4 14 0" fill="none" stroke="#67e8f9" strokeWidth="3" strokeLinecap="round" />
      ) : (
        <path d={happy ? "M51 63q9 9 18 0" : "M53 64q7 5 14 0"} fill="none" stroke="#67e8f9" strokeWidth="3" strokeLinecap="round" />
      )}
    </motion.svg>
  );
}
