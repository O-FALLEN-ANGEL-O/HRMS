/**
 * Boot script for the static error pages in public/errors. Works without
 * the app: Cloudflare serves these when HR+ itself can't answer. Picks the
 * error from ?code=, the page's data-code, or the code inside Cloudflare's
 * error box, then fills in the words and starts the 3D scene.
 */
import { errorInfo } from "./catalog";
import { paletteFor } from "./engine";
import { mountScene } from "./mount";

function codeFromBox(): string | null {
  const box = document.getElementById("cf-details");
  const text = box?.textContent ?? "";
  if (!text || text.includes("::")) return null;
  const m = text.match(/\b(?:Error\s*)?(1\d{3}|5\d{2}|4\d{2})\b/);
  return m ? m[1]! : null;
}

function boot() {
  const root = document.documentElement;
  try {
    const s = localStorage.getItem("hrp-scheme");
    if (s) root.dataset.scheme = s;
  } catch {}
  const q = new URLSearchParams(location.search).get("code");
  const code = (q && /^[\w-]{1,12}$/.test(q) ? q : null) ?? codeFromBox() ?? root.dataset.code ?? "500";
  const info = errorInfo(code);
  const set = (id: string, v: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  const numeric = /^\d+$/.test(code);
  set("e-place", info.place);
  set("e-code", numeric ? `Error ${code}` : info.place);
  set("e-big", numeric ? code : code === "offline" ? "· · ·" : "");
  set("e-title", info.title);
  set("e-body", info.body);
  set("e-hint", info.hint);
  document.title = `${numeric ? code + " · " : ""}${info.title} · HR+`;
  const retry = document.getElementById("e-retry");
  if (retry) {
    retry.hidden = !info.retry;
    retry.addEventListener("click", () => location.reload());
  }
  const back = document.getElementById("e-back");
  back?.addEventListener("click", (e) => {
    if (history.length > 1) {
      e.preventDefault();
      history.back();
    }
  });
  document.body.dataset.family = info.family;
  // Tokens Cloudflare didn't replace (page opened directly) are hidden.
  document.querySelectorAll<HTMLElement>("[data-token]").forEach((el) => {
    if ((el.textContent ?? "").includes("::")) el.hidden = true;
  });
  const details = document.getElementById("cf-details");
  if (details && (details.textContent ?? "").trim().startsWith("::")) details.closest("details")?.setAttribute("hidden", "");

  const canvas = document.getElementById("e-canvas") as HTMLCanvasElement | null;
  if (canvas) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    mountScene(canvas, info.family, paletteFor(root.dataset.scheme), reduced);
  }
  if (code === "offline") addEventListener("online", () => location.reload());
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
