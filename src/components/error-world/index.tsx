"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Mascot } from "../assistant/mascot";
import { errorInfo } from "@/lib/error3d/catalog";
import { paletteFor } from "@/lib/error3d/engine";
import { mountScene } from "@/lib/error3d/mount";
import { scopedErrorCss } from "@/lib/error3d/styles";

type Props = {
  /** HTTP or Cloudflare code, or "offline". Picks the 3D scene and the wording. */
  code: string;
  /** Translated words, when the page has them. Falls back to the catalog's English. */
  words?: Partial<{ place: string; title: string; body: string; retry: string; home: string; hint: string }>;
  homeHref?: string;
  onRetry?: () => void;
  reference?: string;
};

/**
 * Full-screen 3D error page inside the app. Same scenes, layout and styles as
 * the static pages in public/errors, so an error looks the same wherever it
 * comes from. With reduced motion it draws one still frame.
 */
export function ErrorWorld({ code, words = {}, homeHref = "/home", onRetry, reference }: Props) {
  const info = errorInfo(code);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ctl = useRef<{ gather(): void; destroy(): void } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reduced, setReduced] = useState(false);
  const css = useMemo(() => scopedErrorCss(".hr-error"), []);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setReduced(still);
    ctl.current = mountScene(el, info.family, paletteFor(document.documentElement.dataset.scheme), still);
    return () => ctl.current?.destroy();
  }, [info.family]);

  const retry = () => {
    if (!onRetry || busy) return;
    if (reduced || info.family !== "storm") return onRetry();
    // The paper gathers into a pile first.
    setBusy(true);
    ctl.current?.gather();
    setTimeout(() => {
      setBusy(false);
      onRetry();
    }, 900);
  };

  const numeric = /^\d+$/.test(code);
  const place = words.place ?? info.place;
  return (
    <div className="hr-error" data-family={info.family} style={{ position: "fixed", inset: 0, zIndex: 70 }}>
      <style>{css}</style>
      <canvas ref={canvas} aria-hidden />
      <div className="top">
        <a href="/">
          <svg width="18" height="18" viewBox="0 0 64 64" aria-hidden>
            <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="7" />
            <path d="M32 10a22 22 0 0 1 20.9 15.2" fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" />
            <path d="M32 22v20M22 32h20" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
          </svg>
          <span>
            HR+ <span className="dot">·</span> {place}
          </span>
        </a>
        <span className="code">{numeric ? `Error ${code}` : place}</span>
      </div>
      <main>
        <p className="big rise" aria-hidden>
          {numeric ? code : code === "offline" ? "· · ·" : ""}
        </p>
        <h1 className="rise r1">{words.title ?? info.title}</h1>
        <p className="body rise r2">{words.body ?? info.body}</p>
        {reference ? (
          <p className="body rise r2" style={{ fontFamily: "ui-monospace, monospace", fontSize: ".7rem", opacity: 0.6 }}>
            {reference}
          </p>
        ) : null}
        <div className="actions rise r3">
          {onRetry ? (
            <button className="btn" type="button" onClick={retry} disabled={busy}>
              {words.retry ?? "Try again"} <span aria-hidden>→</span>
            </button>
          ) : null}
          <a className={onRetry ? "link" : "btn"} href={homeHref}>
            {words.home ?? "Back to HR+"}
            {onRetry ? null : <span aria-hidden> →</span>}
          </a>
        </div>
      </main>
      <div className="pip" aria-hidden>
        <Mascot persona="employee" mood={info.family === "lost" || info.family === "dark" ? "thinking" : "concerned"} size={92} />
      </div>
      <div className="foot">
        <span className="hint">{words.hint ?? info.hint}</span>
      </div>
    </div>
  );
}
