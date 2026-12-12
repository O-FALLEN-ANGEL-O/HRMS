"use client";

import { motion, useReducedMotion } from "motion/react";

/** Title, text and actions under an error scene, rising in one after another. */
export function ErrorCopy({ children }: { children: React.ReactNode }) {
  const still = !!useReducedMotion();
  return (
    <motion.div
      className="flex flex-col items-center text-center"
      initial={still ? false : "hidden"}
      animate="show"
      variants={{ show: { transition: { staggerChildren: 0.08, delayChildren: 0.35 } } }}
    >
      {children}
    </motion.div>
  );
}

export function Rise({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300, damping: 26 } } }}
    >
      {children}
    </motion.div>
  );
}
