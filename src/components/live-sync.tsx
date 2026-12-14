"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as Popover from "@radix-ui/react-popover";
import { toast } from "sonner";
import { Avatar } from "./ui-base";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

type Person = { employeeId: string; name: string; hue: number };
type Live = { status: "connecting" | "live" | "offline"; online: Person[] };
const LiveContext = createContext<Live>({ status: "connecting", online: [] });

type Latest = { id: string; title: string; vars: string | null; href: string | null } | null;

/**
 * Keeps every open page in step with the company's data. A WebSocket to the
 * company's database object says which tables changed; we then re-fetch the
 * current page (server components only, client state is kept). New
 * notifications pop up as a toast. Reconnects with backoff.
 *
 * Each connect and each refresh is a Worker request, so on the free plan this
 * stays frugal: refreshes are at least 5 s apart, hidden tabs don't reconnect
 * until they're shown again, and after several failed connects in a row (for
 * example a session ended by the nightly demo reset) it stops until the tab
 * is shown again or the network comes back.
 */
const MIN_REFRESH_GAP = 5000;
const MAX_FAILED_CONNECTS = 5;
export function LiveSync({ latest, children }: { latest: Latest; children: React.ReactNode }) {
  const router = useRouter();
  const t = useT();
  const [live, setLive] = useState<Live>({ status: "connecting", online: [] });
  const lastRefresh = useRef(0);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stale = useRef(false);
  const seen = useRef<string | null>(latest?.id ?? null);

  // Toast when a newer notification arrives after a refresh.
  useEffect(() => {
    if (!latest || latest.id === seen.current) return;
    const first = seen.current === null && !latest;
    seen.current = latest.id;
    if (first) return;
    toast(t(latest.title, latest.vars ? JSON.parse(latest.vars) : undefined), {
      action: latest.href ? { label: t("Open"), onClick: () => router.push(latest.href!) } : undefined,
    });
  }, [latest, router, t]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry = 0;
    let failed = 0;
    let opened = false;
    let closed = false;
    let ping: ReturnType<typeof setInterval> | null = null;
    let reconnect: ReturnType<typeof setTimeout> | null = null;

    const refresh = () => {
      if (document.hidden) {
        stale.current = true;
        return;
      }
      const wait = Math.max(0, MIN_REFRESH_GAP - (Date.now() - lastRefresh.current));
      if (pending.current) return;
      pending.current = setTimeout(() => {
        pending.current = null;
        lastRefresh.current = Date.now();
        router.refresh();
      }, wait + 150);
    };

    const connect = () => {
      reconnect = null;
      if (closed) return;
      opened = false;
      setLive((l) => ({ ...l, status: "connecting" }));
      ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/live`);
      ws.onopen = () => {
        retry = 0;
        failed = 0;
        opened = true;
        setLive((l) => ({ ...l, status: "live" }));
        ping = setInterval(() => ws?.readyState === 1 && ws.send("ping"), 30_000);
        // Catch up on anything missed while disconnected.
        if (stale.current) {
          stale.current = false;
          refresh();
        }
      };
      ws.onmessage = (e) => {
        if (e.data === "pong") return;
        try {
          const msg = JSON.parse(e.data) as { type: string; tables?: string[]; online?: Person[] };
          if (msg.type === "changed") refresh();
          else if (msg.type === "presence") setLive((l) => ({ ...l, online: msg.online ?? [] }));
          else if (msg.type === "reset") location.reload();
        } catch {}
      };
      ws.onclose = () => {
        if (ping) clearInterval(ping);
        setLive((l) => ({ ...l, status: "offline" }));
        stale.current = true;
        if (closed) return;
        if (!opened) failed++;
        // Hidden tab, or the server keeps refusing (e.g. signed out): wait for the
        // tab to be shown again or the network to come back instead of retrying.
        if (document.hidden || failed >= MAX_FAILED_CONNECTS) return;
        const delay = Math.min(30_000, 1000 * 2 ** retry++) + Math.random() * 500;
        reconnect = setTimeout(connect, delay);
      };
    };

    const onVisible = () => {
      if (!document.hidden && stale.current) {
        stale.current = false;
        refresh();
      }
      if (!document.hidden && ws?.readyState === WebSocket.CLOSED && !reconnect) {
        failed = 0;
        retry = 0;
        connect();
      }
    };
    const onOnline = () => {
      if (ws?.readyState !== WebSocket.OPEN) {
        if (reconnect) clearTimeout(reconnect);
        retry = 0;
        failed = 0;
        connect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      closed = true;
      if (ping) clearInterval(ping);
      if (reconnect) clearTimeout(reconnect);
      if (pending.current) clearTimeout(pending.current);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      ws?.close();
    };
  }, [router]);

  return <LiveContext.Provider value={live}>{children}</LiveContext.Provider>;
}

/** Small "Live" dot in the top bar; opens a list of who's online now. */
export function LiveStatus() {
  const t = useT();
  const { status, online } = useContext(LiveContext);
  const label = status === "live" ? t("Live: changes appear instantly") : status === "connecting" ? t("Connecting…") : t("Reconnecting…");
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          className="hover:bg-surface-2 text-ink-2 flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-xs"
          aria-label={`${label}. ${t("{n} online", { n: online.length })}`}
        >
          <span className={cn("relative grid size-2.5 place-items-center")}>
            <span className={cn("size-2 rounded-full", status === "live" ? "bg-teal" : status === "connecting" ? "bg-marigold" : "bg-rose")} />
            {status === "live" ? <span className="bg-teal absolute inset-0 animate-ping rounded-full opacity-40 motion-reduce:hidden" /> : null}
          </span>
          <span className="tabular hidden sm:inline">{online.length || ""}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="border-line bg-surface z-50 w-60 rounded-[12px] border p-2 shadow-[var(--shadow)]">
          <p className="px-1.5 pb-1 text-sm font-medium">{label}</p>
          <p className="text-ink-3 px-1.5 pb-2 text-xs">{t("{n} online", { n: online.length })}</p>
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {online.map((p) => (
              <li key={p.employeeId} className="flex items-center gap-2 px-1.5 py-1 text-sm">
                <Avatar name={p.name} hue={p.hue} size={24} />
                <span className="truncate">{p.name}</span>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
