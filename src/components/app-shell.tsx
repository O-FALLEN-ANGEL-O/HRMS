"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Command } from "cmdk";
import * as Popover from "@radix-ui/react-popover";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Bell, LogOut, Menu, Search, UserRound, Repeat2, X, Download, ShieldCheck } from "lucide-react";
import { ICONS } from "./icons";
import { Avatar, Button } from "./ui";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";
import { LiveStatus } from "./live-sync";
import { signOut } from "@/app/actions/auth";
import { markAllRead } from "@/app/actions/notifications";
import { cn } from "@/lib/utils";
import { useFmt, useLang, useT } from "@/lib/i18n/client";
import { LanguageMenu } from "./language-menu";
import type { NavItem } from "@/lib/nav";

type ShellNav = Omit<NavItem, "show">;
type ShellUser = { id: string; name: string; title: string; role: string; hue: number; isDemo: boolean };
type ShellNotification = { id: string; title: string; vars: string | null; href: string | null; read: boolean; createdAt: string };

const ROLE_LABEL: Record<string, string> = { admin: "Admin", hr: "HR", manager: "Manager", employee: "Employee", recruiter: "Recruiter" };

function isActive(pathname: string, href: string) {
  if (href === "/people") return pathname === "/people" || /^\/people\/(?!org)/.test(pathname);
  return pathname === href || pathname.startsWith(href + "/");
}

function NavList({ nav, approvals, documents, onNavigate }: { nav: ShellNav[]; approvals: number; documents: number; onNavigate?: () => void }) {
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

export function AppShell({
  user,
  nav,
  approvals,
  documents,
  notifications,
  people,
  orgName,
  children,
}: {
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
  const [drawer, setDrawer] = useState(false);
  const pathname = usePathname();
  const t = useT();
  const off = useLang() === "ar" ? "100%" : "-100%";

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
    setDrawer(false);
  }, [pathname]);

  return (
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

      <AnimatePresence>
        {drawer ? (
          <motion.div className="fixed inset-0 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-[#0b1020]/40" onClick={() => setDrawer(false)} />
            <motion.aside
              initial={{ x: off }}
              animate={{ x: 0 }}
              exit={{ x: off }}
              transition={{ type: "spring", stiffness: 380, damping: 36 }}
              className="bg-paper absolute inset-y-0 start-0 flex w-[272px] flex-col px-3 py-4 shadow-xl"
              aria-label={t("Navigation")}
            >
              <div className="flex items-center justify-between px-2 pb-4">
                <Logo href="/home" />
                <Button variant="ghost" size="icon" onClick={() => setDrawer(false)} aria-label={t("Close menu")}>
                  <X />
                </Button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <NavList nav={nav} approvals={approvals} documents={documents} onNavigate={() => setDrawer(false)} />
              </div>
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="min-w-0">
        <header className="border-line bg-paper/85 sticky top-0 z-30 border-b backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-3 px-4 sm:px-6 lg:px-8">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setDrawer(true)} aria-label={t("Open menu")}>
              <Menu />
            </Button>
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
              <LanguageMenu />
              <ThemeToggle />
              <Notifications items={notifications} />
              <UserMenu user={user} />
            </div>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </main>
      </div>

      <CommandPalette open={paletteOpen} setOpen={setPaletteOpen} nav={nav} people={people} />
    </div>
  );
}
