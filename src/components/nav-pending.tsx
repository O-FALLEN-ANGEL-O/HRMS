"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CalendarSkeleton, FeedSkeleton, ListsSkeleton, PageSkeleton, TableSkeleton } from "./skeletons";

/**
 * Instant feedback on navigation. Links don't prefetch (to save Workers requests), so Next.js
 * keeps the old page up until the new one's data arrives. Instead: a thin progress bar at once,
 * and the destination's skeleton in place of the old page if it takes more than a blink.
 * Same-page changes (tabs, ?week=) only get the bar.
 */
function skeletonFor(path: string) {
  if (path.startsWith("/feed")) return <FeedSkeleton />;
  if (path.startsWith("/attendance")) return <CalendarSkeleton />;
  if (path.startsWith("/timesheets") || path.startsWith("/shifts") || path.startsWith("/pay/cycles")) return <TableSkeleton />;
  if (["/pay", "/learning", "/letters", "/approvals"].some((p) => path.startsWith(p))) return <ListsSkeleton />;
  return <PageSkeleton />;
}

export function useNavPending() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [target, setTarget] = useState<{ path: string; samePage: boolean } | null>(null);
  const [phase, setPhase] = useState(0); // 0 idle, 1 bar, 2 skeleton

  useEffect(() => {
    setTarget(null);
    setPhase(0);
  }, [pathname, search]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download") || a.getAttribute("href")?.startsWith("#")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/errors/")) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      setTarget({ path: url.pathname, samePage: url.pathname === location.pathname });
    };
    // Capture phase: Next's Link cancels the click before it bubbles up.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (!target) return;
    const bar = setTimeout(() => setPhase(1), 80);
    const skel = target.samePage ? undefined : setTimeout(() => setPhase(2), 220);
    const giveUp = setTimeout(() => (setTarget(null), setPhase(0)), 20_000);
    return () => {
      clearTimeout(bar);
      if (skel) clearTimeout(skel);
      clearTimeout(giveUp);
    };
  }, [target]);

  return {
    bar: phase >= 1,
    skeleton: phase === 2 && target ? skeletonFor(target.path) : null,
  };
}

export function NavBar({ on }: { on: boolean }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden ${on ? "opacity-100" : "opacity-0"} transition-opacity`}
    >
      {on ? <div className="nav-progress bg-marigold h-full" /> : null}
    </div>
  );
}

/** The page area: the old page is hidden (not unmounted) while the destination's skeleton shows. */
export function PendingMain({ children }: { children: React.ReactNode }) {
  const { bar, skeleton } = useNavPending();
  return (
    <>
      <NavBar on={bar} />
      <div hidden={!!skeleton}>{children}</div>
      {skeleton}
    </>
  );
}
