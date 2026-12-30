"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { whenIdle } from "@/lib/idle";

/**
 * Browsers can't block screenshots or dev tools. This does what is possible:
 * - a console warning (stops "paste this code" scams that steal sessions)
 * - a shutter notice when a screenshot shortcut is pressed
 * Printing stays on: payslips and documents are meant to be printed.
 */
let warned = false;

function consoleWarning() {
  if (warned) return;
  warned = true;
  const big = "font:800 44px/1.1 system-ui,sans-serif;color:#e5484d;text-shadow:2px 2px 0 #0f1528";
  const body = "font:500 15px/1.5 system-ui,sans-serif;color:inherit";
  console.log("%cStop.", big);
  console.log(
    "%cThis is a developer tool. If someone told you to paste something here, it's a scam that gives them your HR+ account, payslips and documents.\nNothing here unlocks features. Close this panel.\nFound a security problem? Email contact@praxel.space.",
    body,
  );
}

function isShotKey(e: KeyboardEvent) {
  if (e.key === "PrintScreen") return true;
  // macOS: Cmd+Shift+3/4/5/6; Windows Snipping: Win+Shift+S
  if (e.metaKey && e.shiftKey && ["3", "4", "5", "6", "s", "S"].includes(e.key)) return true;
  return false;
}

export function ScreenGuard() {
  const t = useT();
  const [shot, setShot] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => whenIdle(consoleWarning, 4000), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isShotKey(e)) return;
      setShot((n) => n + 1);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setShot(0), 3200);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return (
    <>
      {shot ? (
        <div key={shot} role="alert" className="shot-guard" onClick={() => setShot(0)}>
          <div className="shot-guard__blades" aria-hidden>
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} style={{ ["--i" as string]: i }} />
            ))}
          </div>
          <div className="shot-guard__card">
            <svg viewBox="0 0 48 48" className="shot-guard__icon" aria-hidden>
              <rect x="6" y="13" width="36" height="26" rx="5" />
              <path d="M17 13l3-5h8l3 5" />
              <circle cx="24" cy="26" r="7" />
              <path d="M8 42L40 8" className="shot-guard__slash" />
            </svg>
            <p className="shot-guard__title">{t("Hold on, this screen has private data")}</p>
            <p className="shot-guard__text">{t("Pay, documents and personal details shouldn't be shared as screenshots. Use Export or a share link, so access stays logged.")}</p>
          </div>
        </div>
      ) : null}
    </>
  );
}
