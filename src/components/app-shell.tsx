"use client";

import Link from "@/components/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, Suspense, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Command } from "cmdk";
import * as Popover from "@radix-ui/react-popover";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Bell, LogOut, Search, UserRound, Repeat2, X, Download, ShieldCheck, LayoutGrid } from "lucide-react";
import { ICONS } from "./icons";
import { Avatar, Button } from "./ui";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";
import { LiveStatus } from "./live-sync";
import { signOut } from "@/app/actions/auth";
import { markAllRead } from "@/app/actions/notifications";
import { cn } from "@/lib/utils";
import { useFmt, useT } from "@/lib/i18n/client";
import { LanguageMenu } from "./language-menu";
import type { NavItem } from "@/lib/nav";
import type { Persona } from "@/lib/assistant/intents";
import { Mascot, OUTFITS } from "./assistant/mascot";
import { PendingMain } from "./nav-pending";

type ShellNav = Omit<NavItem, "show">;
type ShellUser = { id: string; name: string; title: string; role: string; hue: number; isDemo: boolean };
type ShellNotification = { id: string; title: string; vars: string | null; href: string | null; read: boolean; createdAt: string };

const ROLE_LABEL: Record<string, string> = { admin: "Admin", hr: "HR", manager: "Manager", employee: "Employee", recruiter: "Recruiter" };

function isActive(pathname: string, href: string) {
  if (href === "/people") return pathname === "/people" || /^\/people\/(?!org)/.test(pathname);
  return pathname === href || pathname.startsWith(href + "/");
}

/** Unread feed posts and acknowledgements owed, for the Feed badge. */
const FeedBadge = createContext(0);

function NavList({ nav, approvals, documents, onNavigate }: { nav: ShellNav[]; approvals: number; documents: number; onNavigate?: () => void }) {
  const feed = useContext(FeedBadge);
  const pathname = usePathname();
  const t = useT();
  const groups = useMemo(() => {
    const m = new Map<string, ShellNav[]>();
    for (const n of nav) m.set(n.group, [...(m.get(n.group) ?? []), n]);
    return [...m.entries()];
  }, [nav]);

  return (
    <nav aria-label={t("Main")} className="space-y-5">
      {groups.map(([group, items]) => (
        <div key={group}>
          <p className="text-ink-3 px-3 pb-1.5 text-xs font-medium">{t(group)}</p>
          <ul className="space-y-0.5">
            {items.map((item) => {
              const Icon = ICONS[item.icon]!;
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex items-center gap-3 rounded-[9px] px-3 py-2 text-[0.9rem] transition-colors",
                      active ? "text-ink font-medium" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    {active ? (
                      <motion.span
                        layoutId="nav-active"
                        className="border-line bg-surface absolute inset-0 rounded-[9px] border shadow-[0_1px_2px_rgb(24_32_58/0.06)]"
                        transition={{ type: "spring", stiffness: 500, damping: 38 }}
                      />
                    ) : null}
                    <Icon className={cn("relative size-[18px]", active ? "text-ink" : "text-ink-3")} aria-hidden />
                    <span className="relative flex-1">{t(item.label)}</span>
                    {item.badge === "approvals" && approvals > 0 ? (
                      <span
                        className="bg-marigold tabular text-on-marigold relative rounded-full px-1.5 text-xs font-semibold"
                        aria-label={t("{n} waiting", { n: approvals })}
                      >
                        {approvals}
                      </span>
                    ) : null}
                    {item.badge === "feed" && feed > 0 ? (
                      <span className="bg-ink text-paper tabular relative rounded-full px-1.5 text-xs font-semibold" aria-label={t("{n} new", { n: feed })}>
                        {feed}
                      </span>
                    ) : null}
                    {item.badge === "documents" && documents > 0 ? (
                      <span
                        className="bg-sky tabular relative rounded-full px-1.5 text-xs font-semibold text-white"
                        aria-label={t("{n} to sign", { n: documents })}
                      >
                        {documents}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function CommandPalette({
  open,
  setOpen,
  nav,
  people,
}: {
  open: boolean;
  setOpen: (o: boolean) => void;
  nav: ShellNav[];
  people: { id: string; name: string; title: string }[];
}) {
  const router = useRouter();
  const t = useT();
  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };
  const actions = [
    { label: "Clock in or out", href: "/attendance" },
    { label: "See my shifts", href: "/shifts" },
    { label: "Sign a document", href: "/documents" },
    { label: "Apply for time off", href: "/time-off?new=1" },
    { label: "File an expense", href: "/expenses?new=1" },
    { label: "Raise a helpdesk ticket", href: "/helpdesk?new=1" },
    { label: "Ask the HR assistant", href: "/assistant" },
    { label: "Give kudos", href: "/feed?kudos=1" },
  ];
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="data-[state=open]:animate-in data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-[#0b1020]/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content className="border-line bg-surface data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.98] fixed top-[12vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-[var(--radius-panel)] border shadow-[0_30px_80px_-24px_rgb(0_0_0/0.5)]">
          <DialogPrimitive.Title className="sr-only">{t("Search HR+")}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{t("Jump to a page, a person or an action")}</DialogPrimitive.Description>
          <Command
            label={t("Search HR+")}
            className="[&_[cmdk-group-heading]]:text-ink-3 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs"
          >
            <div className="border-line flex items-center gap-2 border-b px-4">
              <Search className="text-ink-3 size-4" aria-hidden />
              <Command.Input
                autoFocus
                placeholder={t("Search pages, people and actions")}
                className="placeholder:text-ink-3 h-12 w-full bg-transparent text-[0.95rem] outline-none"
              />
            </div>
            <Command.List className="max-h-[55vh] overflow-y-auto p-1.5">
              <Command.Empty className="text-ink-2 px-3 py-6 text-center text-sm">
                {t("No matches. Try a person's name or a page like “payroll”.")}
              </Command.Empty>
              <Command.Group heading={t("Do something")}>
                {actions.map((a) => (
                  <Command.Item
                    key={a.href}
                    value={a.label}
                    onSelect={() => go(a.href)}
                    className="data-[selected=true]:bg-surface-2 cursor-pointer rounded-md px-3 py-2 text-sm"
                  >
                    {t(a.label)}
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading={t("Go to")}>
                {nav.map((n) => {
                  const Icon = ICONS[n.icon]!;
                  return (
                    <Command.Item
                      key={n.href}
                      value={`page ${n.label}`}
                      onSelect={() => go(n.href)}
                      className="data-[selected=true]:bg-surface-2 flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm"
                    >
                      <Icon className="text-ink-3 size-4" aria-hidden /> {t(n.label)}
                    </Command.Item>
                  );
                })}
              </Command.Group>
              <Command.Group heading={t("People")}>
                {people.map((p) => (
                  <Command.Item
                    key={p.id}
                    value={`person ${p.name} ${p.title}`}
                    onSelect={() => go(`/people/${p.id}`)}
                    className="data-[selected=true]:bg-surface-2 cursor-pointer rounded-md px-3 py-2 text-sm"
                  >
                    {p.name} <span className="text-ink-3">{p.title}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Notifications({ items }: { items: ShellNotification[] }) {
  const unread = items.filter((n) => !n.read).length;
  const [pending, start] = useTransition();
  const t = useT();
  const fmt = useFmt();
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label={unread ? t("Notifications, {n} unread", { n: unread }) : t("Notifications")} className="relative">
          <Bell />
          {unread ? <span className="bg-marigold ring-paper absolute top-2 right-2 size-2 rounded-full ring-2" /> : null}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="border-line bg-surface data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-1 z-50 w-[22rem] max-w-[calc(100vw-1.5rem)] rounded-[12px] border shadow-[var(--shadow)]"
        >
          <div className="border-line flex items-center justify-between border-b px-4 py-2.5">
            <p className="font-display font-semibold">{t("Notifications")}</p>
            {unread ? (
              <button className="text-sky text-sm hover:underline disabled:opacity-50" disabled={pending} onClick={() => start(() => markAllRead())}>
                {t("Mark all read")}
              </button>
            ) : null}
          </div>
          {items.length ? (
            <ul className="max-h-80 overflow-y-auto py-1">
              {items.map((n) => (
                <li key={n.id}>
                  <Link href={n.href ?? "/home"} className="hover:bg-surface-2 flex gap-3 px-4 py-2.5">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-marigold")} aria-hidden />
                    <span className="min-w-0">
                      <span className={cn("block text-sm", !n.read && "font-medium")}>{t(n.title, n.vars ? JSON.parse(n.vars) : undefined)}</span>
                      <span className="text-ink-3 text-xs">{fmt.timeAgo(n.createdAt)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-2 px-4 py-8 text-center text-sm">{t("You’re all caught up.")}</p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function UserMenu({ user }: { user: ShellUser }) {
  const t = useT();
  return (
    <Popover.Root>
      <Popover.Trigger className="hover:bg-surface-2 flex items-center gap-2.5 rounded-full py-1 ps-1 pe-1 sm:pe-3" aria-label={t("Account menu")}>
        <Avatar name={user.name} hue={user.hue} size={32} />
        <span className="hidden text-start leading-tight sm:block">
          <span className="block text-sm font-medium">{user.name}</span>
          <span className="text-ink-3 block text-xs">{t(ROLE_LABEL[user.role] ?? user.role)}</span>
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="border-line bg-surface data-[state=open]:animate-in data-[state=open]:fade-in-0 z-50 w-60 rounded-[12px] border p-1.5 shadow-[var(--shadow)]"
        >
          <div className="px-2.5 py-2">
            <p className="text-sm font-medium">{user.name}</p>
            <p className="text-ink-3 text-xs">{user.title}</p>
          </div>
          <Link href={`/people/${user.id}`} className="hover:bg-surface-2 flex items-center gap-2 rounded-md px-2.5 py-2 text-sm">
            <UserRound className="text-ink-3 size-4" aria-hidden /> {t("My profile")}
          </Link>
          <Link href="/account" className="hover:bg-surface-2 flex items-center gap-2 rounded-md px-2.5 py-2 text-sm">
            <ShieldCheck className="text-ink-3 size-4" aria-hidden /> {t("My account")}
          </Link>
          {user.isDemo ? (
            <Link href="/demo" className="hover:bg-surface-2 flex items-center gap-2 rounded-md px-2.5 py-2 text-sm">
              <Repeat2 className="text-ink-3 size-4" aria-hidden /> {t("Switch person")}
            </Link>
          ) : null}
          <a href="/api/export/me" download className="hover:bg-surface-2 flex items-center gap-2 rounded-md px-2.5 py-2 text-sm">
            <Download className="text-ink-3 size-4" aria-hidden /> {t("Download my data")}
          </a>
          <div className="border-line text-ink-3 my-1 flex gap-3 border-t px-2.5 pt-2 pb-1 text-xs">
            <Link href="/privacy" className="hover:text-ink">
              {t("Privacy")}
            </Link>
            <Link href="/terms" className="hover:text-ink">
              {t("Terms")}
            </Link>
            <Link href="/cookies" className="hover:text-ink">
              {t("Cookies")}
            </Link>
          </div>
          <form action={signOut}>
            <button className="text-rose hover:bg-rose-soft flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm">
              <LogOut className="size-4" aria-hidden /> {t("Sign out")}
            </button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const TAB_PICK = ["/home", "/time-off", "pip", "/approvals|/attendance", "more"] as const;

/** Phone and tablet navigation: a bottom tab bar with Pip in the middle and everything else under More. */
function TabBar({
  nav,
  approvals,
  documents,
  persona,
  onMore,
  moreOpen,
}: {
  nav: ShellNav[];
  approvals: number;
  documents: number;
  persona: Persona;
  onMore: () => void;
  moreOpen: boolean;
}) {
  const pathname = usePathname();
  const t = useT();
  const [pip, setPip] = useState({ open: false, nudges: 0 });
  useEffect(() => {
    const on = (e: Event) => setPip((e as CustomEvent<{ open: boolean; nudges: number }>).detail);
    window.addEventListener("pip:state", on);
    return () => window.removeEventListener("pip:state", on);
  }, []);
  const byHref = new Map(nav.map((n) => [n.href, n]));
  const slots = TAB_PICK.map((k) => {
    if (k === "pip" || k === "more") return k;
    return (
      k
        .split("|")
        .map((h) => byHref.get(h))
        .find(Boolean) ?? null
    );
  }).filter((x): x is ShellNav | "pip" | "more" => x !== null);
  const inTabs = new Set(slots.filter((x): x is ShellNav => typeof x !== "string").map((x) => x.href));
  const moreActive = moreOpen || (![...inTabs].some((h) => isActive(pathname, h)) && !pathname.startsWith("/assistant"));
  const feed = useContext(FeedBadge);
  const moreBadge = (inTabs.has("/approvals") ? 0 : approvals) + documents + (inTabs.has("/feed") ? 0 : feed);
  const outfit = OUTFITS[persona];

  // Scrolling down tucks the bar into icons only (more room to read); any scroll up brings labels back.
  // Written straight to the element's data attribute (CSS does the rest), so scrolling never
  // re-renders the tab bar; that re-render was the one task over 50 ms while scrolling.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    let last = scrollY;
    let frame = 0;
    const on = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = scrollY;
        if (Math.abs(y - last) < 8) return;
        const next = String(y > last && y > 120);
        if (navRef.current && navRef.current.dataset.compact !== next) navRef.current.dataset.compact = next;
        last = y;
      });
    };
    addEventListener("scroll", on, { passive: true });
    return () => {
      removeEventListener("scroll", on);
      cancelAnimationFrame(frame);
    };
  }, []);
  useEffect(() => {
    if (navRef.current) navRef.current.dataset.compact = "false";
  }, [pathname]);

  return (
    <nav
      aria-label={t("Main")}
      ref={navRef}
      data-compact="false"
      className="tabbar border-line bg-paper/90 fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden print:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-xl" style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}>
        {slots.map((slot) => {
          if (slot === "pip") {
            const onAssistant = pathname.startsWith("/assistant");
            return (
              <li key="pip" className="relative flex justify-center">
                {onAssistant ? (
                  <Link
                    href="/home"
                    className="absolute -top-5 grid size-14 place-items-center rounded-full shadow-[0_10px_24px_-8px_rgb(0_0_0/0.4)] ring-4 ring-[var(--paper)]"
                    style={{ background: outfit.body }}
                    aria-label={t("Close Pip")}
                  >
                    <X className="size-6 text-white" aria-hidden />
                  </Link>
                ) : (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    onClick={() => window.dispatchEvent(new Event("pip:toggle"))}
                    aria-label={pip.open ? t("Close Pip") : t("Ask Pip, your HR+ assistant")}
                    aria-expanded={pip.open}
                    className="bg-surface absolute -top-5 grid size-14 place-items-center rounded-full shadow-[0_10px_24px_-8px_rgb(0_0_0/0.4)] ring-4 ring-[var(--paper)]"
                    style={{ backgroundImage: `radial-gradient(circle at 50% 75%, ${outfit.body}33, transparent 70%)` }}
                  >
                    <Mascot persona={persona} size={44} follow={false} />
                    {pip.nudges && !pip.open ? (
                      <span className="bg-rose absolute -end-0.5 -top-0.5 grid size-5 place-items-center rounded-full text-[11px] font-bold text-white ring-2 ring-[var(--paper)]">
                        {pip.nudges}
                      </span>
                    ) : null}
                  </motion.button>
                )}
                <span className="tab-label text-ink-3 mt-auto pb-2 text-[0.68rem] font-medium" aria-hidden>
                  Pip
                </span>
              </li>
            );
          }
          const active = slot === "more" ? moreActive : isActive(pathname, slot.href);
          const Icon = slot === "more" ? LayoutGrid : ICONS[slot.icon]!;
          const badge =
            slot === "more" ? moreBadge : slot.badge === "approvals" ? approvals : slot.badge === "documents" ? documents : slot.badge === "feed" ? feed : 0;
          const label = slot === "more" ? t("More") : t(slot.label);
          const inner = (
            <>
              <span className="relative grid h-8 w-14 place-items-center">
                {active ? (
                  <motion.span
                    layoutId="tab-active"
                    className="bg-surface-2 absolute inset-0 rounded-full"
                    transition={{ type: "spring", stiffness: 500, damping: 38 }}
                  />
                ) : null}
                <Icon key={active ? "on" : "off"} className={cn("relative size-5", active ? "text-ink tab-icon-pop" : "text-ink-3")} aria-hidden />
                {badge > 0 ? (
                  <span className="bg-marigold text-on-marigold tabular absolute end-1.5 -top-1 min-w-[1.1rem] rounded-full px-1 text-center text-[0.65rem] leading-[1.1rem] font-bold">
                    {badge > 99 ? "99+" : badge}
                  </span>
                ) : null}
              </span>
              <span className={cn("tab-label max-w-full truncate text-[0.68rem]", active ? "text-ink font-semibold" : "text-ink-3 font-medium")}>{label}</span>
            </>
          );
          const cls = "flex h-full w-full flex-col items-center justify-center gap-0.5 px-1";
          return (
            <li key={slot === "more" ? "more" : slot.href}>
              {slot === "more" ? (
                <button type="button" onClick={onMore} className={cls} aria-haspopup="dialog" aria-expanded={moreOpen}>
                  {inner}
                </button>
              ) : (
                <Link href={slot.href} className={cls} aria-current={active ? "page" : undefined}>
                  {inner}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function MoreSheet({
  open,
  setOpen,
  nav,
  approvals,
  documents,
  user,
  orgName,
}: {
  open: boolean;
  setOpen: (o: boolean) => void;
  nav: ShellNav[];
  approvals: number;
  documents: number;
  user: ShellUser;
  orgName: string;
}) {
  const feed = useContext(FeedBadge);
  const t = useT();
  const pathname = usePathname();
  const groups = useMemo(() => {
    const m = new Map<string, ShellNav[]>();
    for (const n of nav) m.set(n.group, [...(m.get(n.group) ?? []), n]);
    return [...m.entries()];
  }, [nav]);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <AnimatePresence>
        {open ? (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-50 bg-[#0b1020]/45 backdrop-blur-[2px] lg:hidden"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              />
            </DialogPrimitive.Overlay>
            <DialogPrimitive.Content asChild forceMount>
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", stiffness: 420, damping: 40 }}
                drag="y"
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.6 }}
                onDragEnd={(_, info) => (info.offset.y > 120 || info.velocity.y > 600) && setOpen(false)}
                className="bg-paper border-line fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-[22px] border-t pb-[env(safe-area-inset-bottom)] shadow-[0_-20px_60px_-20px_rgb(0_0_0/0.4)] lg:hidden"
              >
                <div className="flex justify-center pt-2.5 pb-1" aria-hidden>
                  <span className="bg-line-strong h-1.5 w-10 rounded-full" />
                </div>
                <div className="flex items-center justify-between gap-3 px-5 pb-2">
                  <div className="min-w-0">
                    <DialogPrimitive.Title className="font-display text-lg font-semibold">{t("Everything in HR+")}</DialogPrimitive.Title>
                    <DialogPrimitive.Description className="text-ink-3 truncate text-xs">
                      {user.isDemo ? t("{name}, a demo company", { name: orgName }) : orgName}
                    </DialogPrimitive.Description>
                  </div>
                  <DialogPrimitive.Close asChild>
                    <Button variant="ghost" size="icon" aria-label={t("Close menu")}>
                      <X />
                    </Button>
                  </DialogPrimitive.Close>
                </div>
                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pb-4">
                  {groups.map(([group, items]) => (
                    <section key={group}>
                      <h3 className="text-ink-3 px-1 pb-2 text-xs font-medium">{t(group)}</h3>
                      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {items.map((item, i) => {
                          const Icon = ICONS[item.icon]!;
                          const active = isActive(pathname, item.href);
                          const badge = item.badge === "approvals" ? approvals : item.badge === "documents" ? documents : item.badge === "feed" ? feed : 0;
                          return (
                            <motion.li
                              key={item.href}
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: Math.min(i * 0.025, 0.15) }}
                            >
                              <Link
                                href={item.href}
                                onClick={() => setOpen(false)}
                                aria-current={active ? "page" : undefined}
                                className={cn(
                                  "relative flex h-full min-h-[84px] flex-col items-center justify-center gap-1.5 rounded-[14px] border px-1.5 py-3 text-center text-[0.78rem] leading-tight transition-colors",
                                  active ? "border-ink bg-surface text-ink font-semibold" : "border-line bg-surface text-ink-2 active:bg-surface-2",
                                )}
                              >
                                <Icon className={cn("size-5", active ? "text-ink" : "text-ink-3")} aria-hidden />
                                <span>{t(item.label)}</span>
                                {badge > 0 ? (
                                  <span className="bg-marigold text-on-marigold tabular absolute end-1.5 top-1.5 rounded-full px-1.5 text-[0.65rem] font-bold">
                                    {badge}
                                  </span>
                                ) : null}
                              </Link>
                            </motion.li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                  <section className="border-line flex flex-wrap items-center gap-2 border-t pt-4">
                    <span className="text-ink-3 me-auto text-xs font-medium">{t("Look and language")}</span>
                    <LanguageMenu />
                    <ThemeToggle />
                  </section>
                </div>
              </motion.div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        ) : null}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}

export function AppShell({
  user,
  nav,
  approvals,
  documents,
  notifications,
  people,
  orgName,
  persona,
  feed = 0,
  children,
}: {
  persona: Persona;
  feed?: number;
  user: ShellUser;
  nav: ShellNav[];
  approvals: number;
  documents: number;
  orgName: string;
  notifications: ShellNotification[];
  people: { id: string; name: string; title: string }[];
  children: React.ReactNode;
}) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [more, setMore] = useState(false);
  const pathname = usePathname();
  const t = useT();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    setMore(false);
  }, [pathname]);

  return (
    <FeedBadge.Provider value={feed}>
      <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
        <a
          href="#main"
          className="focus:bg-ink focus:text-paper sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-[60] focus:rounded-md focus:px-3 focus:py-2"
        >
          {t("Skip to content")}
        </a>

        <aside className="border-line sticky top-0 hidden h-dvh flex-col border-e px-3 py-4 lg:flex">
          <div className="px-2 pb-5">
            <Logo href="/home" />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pe-1">
            <NavList nav={nav} approvals={approvals} documents={documents} />
          </div>
          <p className="text-ink-3 px-3 pt-4 text-xs">{user.isDemo ? t("{name}, a demo company", { name: orgName }) : orgName}</p>
        </aside>

        <div className="min-w-0">
          <header className="border-line bg-paper/85 sticky top-0 z-30 border-b backdrop-blur-md">
            <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6 lg:px-8">
              <span className="shrink-0 lg:hidden">
                <Logo href="/home" compact />
              </span>
              <button
                onClick={() => setPaletteOpen(true)}
                className="border-line bg-surface text-ink-3 hover:border-line-strong flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-[10px] border px-3 text-start text-sm transition-colors sm:max-w-md"
              >
                <Search className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{t("Search or jump to…")}</span>
                <kbd className="border-line text-ink-3 ms-auto hidden rounded border px-1.5 font-sans text-[0.7rem] sm:inline">Ctrl K</kbd>
              </button>
              <div className="ms-auto flex items-center gap-1">
                <LiveStatus />
                <span className="hidden items-center gap-1 sm:flex">
                  <LanguageMenu />
                  <ThemeToggle />
                </span>
                <Notifications items={notifications} />
                <UserMenu user={user} />
              </div>
            </div>
          </header>
          <main id="main" className="mx-auto max-w-[1280px] px-4 pt-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 lg:px-8 lg:pb-8">
            <Suspense fallback={children}>
              <PendingMain>{children}</PendingMain>
            </Suspense>
          </main>
        </div>

        <TabBar nav={nav} approvals={approvals} documents={documents} persona={persona} onMore={() => setMore(true)} moreOpen={more} />
        <MoreSheet open={more} setOpen={setMore} nav={nav} approvals={approvals} documents={documents} user={user} orgName={orgName} />
        <CommandPalette open={paletteOpen} setOpen={setPaletteOpen} nav={nav} people={people} />
      </div>
    </FeedBadge.Provider>
  );
}
