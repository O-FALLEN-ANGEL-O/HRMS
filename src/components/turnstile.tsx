"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, opts: Record<string, unknown>) => string; remove: (id: string) => void };
  }
}

/** Cloudflare's human check inside a form; adds a hidden `cf-turnstile-response` field. Renders nothing without a site key. */
export function Turnstile({ siteKey }: { siteKey: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!siteKey || !ref.current) return;
    let id: string | null = null;
    const mount = () => {
      if (ref.current && window.turnstile && !id) id = window.turnstile.render(ref.current, { sitekey: siteKey, theme: "auto", size: "flexible" });
    };
    if (window.turnstile) mount();
    else {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = mount;
      document.head.appendChild(s);
    }
    return () => {
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [siteKey]);
  return siteKey ? <div ref={ref} className="min-h-[65px]" /> : null;
}
