"use client";

import { motion } from "motion/react";
import { TeamLoader, useDelayed } from "./busy";
import { useT } from "@/lib/i18n/client";

/**
 * Public pages (landing, sign-in, invite, verify): a calm full-screen loader.
 * Nothing for the first 250 ms, so fast loads never flash it.
 */
export function PublicLoader() {
  const t = useT();
  const late = useDelayed(true, 250);
  return (
    <div className="bg-paper grid min-h-dvh place-items-center" aria-busy="true" aria-live="polite">
      <span className="sr-only">{t("Loading")}</span>
      {late ? (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="flex flex-col items-center gap-4">
          <TeamLoader size={88} />
          <p className="text-ink-2 text-sm font-medium">{t("Opening HR+")}…</p>
        </motion.div>
      ) : null}
    </div>
  );
}
