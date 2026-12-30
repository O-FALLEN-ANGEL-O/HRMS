"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import { Odometer } from "./odometer";

export { Avatar, Button, SubmitButton, buttonVariants, type ButtonProps } from "./ui-base";

/* ---------------- Status pill ---------------- */

const tone = {
  neutral: "bg-surface-2 text-ink-2",
  good: "bg-teal-soft text-teal",
  bad: "bg-rose-soft text-rose",
  warn: "bg-marigold-soft text-marigold-ink",
  info: "bg-sky-soft text-sky",
};
export type Tone = keyof typeof tone;

export function Pill({ children, t = "neutral", className }: { children: React.ReactNode; t?: Tone; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", tone[t], className)}>
      {children}
    </span>
  );
}

export function statusTone(status: string): Tone {
  if (["approved", "reimbursed", "resolved", "hired", "finalized", "active", "available", "submitted", "open_job"].includes(status)) return "good";
  if (["rejected", "cancelled", "retired", "exited"].includes(status)) return "bad";
  if (["pending", "draft", "in_progress", "offer", "onboarding", "offboarding", "repair"].includes(status)) return "warn";
  if (["interview", "screening", "assigned"].includes(status)) return "info";
  return "neutral";
}

export const statusLabel = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export function StatusPill({ status }: { status: string }) {
  const t = useT();
  return <Pill t={statusTone(status)}>{t(statusLabel(status))}</Pill>;
}

/* ---------------- Layout helpers ---------------- */

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-3xl">{title}</h1>
        {description ? <p className="text-ink-2 mt-1 max-w-[62ch]">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({
  title,
  action,
  children,
  className,
  bodyClassName,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("panel min-w-0", className)}>
      {title ? (
        <header className="border-line flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-4 py-3.5 sm:px-5">
          <h2 className="font-display min-w-0 text-[1.02rem] font-semibold">{title}</h2>
          {action ? <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{action}</div> : null}
        </header>
      ) : null}
      <div className={bodyClassName && /(^|\s)p-\d/.test(bodyClassName) ? bodyClassName : cn("p-4 sm:p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      {icon ? <div className="bg-surface-2 text-ink-3 mb-3 grid size-11 place-items-center rounded-full [&_svg]:size-5">{icon}</div> : null}
      <p className="font-display font-semibold">{title}</p>
      {children ? <p className="text-ink-2 mt-1 max-w-[42ch] text-sm">{children}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint ? <p className="text-ink-3 mt-1 text-xs">{hint}</p> : null}
    </div>
  );
}

export function Progress({ value, tone: t = "ink", label }: { value: number; tone?: "ink" | "teal" | "marigold" | "rose"; label?: string }) {
  const pct = Math.max(0, Math.min(1, value));
  const color = { ink: "bg-ink", teal: "bg-teal", marigold: "bg-marigold", rose: "bg-rose" }[t];
  return (
    <div
      className="bg-surface-2 h-1.5 w-full overflow-hidden rounded-full"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct * 100)}
      aria-label={label}
    >
      <motion.div
        className={cn("h-full rounded-full", color)}
        initial={{ width: 0 }}
        animate={{ width: `${pct * 100}%` }}
        transition={{ type: "spring", stiffness: 120, damping: 22 }}
      />
    </div>
  );
}

/* ---------------- Dialog & Sheet ---------------- */

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({
  title,
  description,
  children,
  side,
  className,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  side?: "right";
  className?: string;
}) {
  const t = useT();
  const closeRef = React.useRef<HTMLButtonElement>(null);
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 fixed inset-0 z-50 bg-scrim/40 backdrop-blur-[2px]" />
      <DialogPrimitive.Content
        className={cn(
          "bg-surface fixed z-50 flex flex-col shadow-[0_24px_60px_-20px_rgb(0_0_0/0.45)] focus:outline-none",
          side === "right"
            ? "border-line data-[state=open]:animate-in ltr:data-[state=open]:slide-in-from-right rtl:data-[state=open]:slide-in-from-left data-[state=closed]:animate-out ltr:data-[state=closed]:slide-out-to-right rtl:data-[state=closed]:slide-out-to-left inset-y-0 end-0 w-full max-w-xl border-s"
            : // Phones: a bottom sheet (thumb reach, swipe down to close). Wider screens: a centred dialog.
              "border-line data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[88dvh] max-sm:rounded-t-[20px] max-sm:border-t max-sm:pb-[env(safe-area-inset-bottom)] max-sm:data-[state=open]:slide-in-from-bottom max-sm:data-[state=closed]:slide-out-to-bottom sm:top-1/2 sm:left-1/2 sm:max-h-[90dvh] sm:w-[calc(100%-2rem)] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[var(--radius-panel)] sm:border sm:data-[state=open]:zoom-in-95 sm:data-[state=closed]:zoom-out-95",
          className,
        )}
        data-sheet={side === "right" ? undefined : ""}
      >
        {side === "right" ? null : <SheetHandle closeRef={closeRef} />}
        <div className="border-line flex items-start justify-between gap-4 border-b px-5 py-4">
          <div>
            <DialogPrimitive.Title className="font-display text-lg font-semibold">{title}</DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="text-ink-2 mt-0.5 text-sm">{description}</DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
            )}
          </div>
          <DialogPrimitive.Close ref={closeRef} className="text-ink-3 hover:bg-surface-2 hover:text-ink -me-1 rounded-md p-1" aria-label={t("Close")}>
            <X className="size-5" />
          </DialogPrimitive.Close>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" data-sheet-body>
          {children}
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

/**
 * The grab bar on top of a phone sheet. Dragging it down more than 80 px (or
 * flicking) closes the sheet; letting go earlier springs it back. The ✕ button
 * and Escape still work, so nobody needs the gesture.
 */
function SheetHandle({ closeRef }: { closeRef: React.RefObject<HTMLButtonElement | null> }) {
  const start = React.useRef<{ y: number; t: number } | null>(null);
  const sheet = (el: HTMLElement) => el.closest<HTMLElement>("[data-sheet]");
  return (
    <div
      aria-hidden
      className="flex touch-none justify-center pt-2.5 pb-1 sm:hidden"
      onPointerDown={(e) => {
        start.current = { y: e.clientY, t: performance.now() };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const dy = Math.max(0, e.clientY - start.current.y);
        const el = sheet(e.currentTarget);
        if (el) el.style.transform = `translateY(${dy}px)`;
      }}
      onPointerUp={(e) => {
        if (!start.current) return;
        const dy = e.clientY - start.current.y;
        const fast = dy > 30 && dy / (performance.now() - start.current.t) > 0.6;
        start.current = null;
        const el = sheet(e.currentTarget);
        if (dy > 80 || fast) closeRef.current?.click();
        else if (el) {
          el.style.transition = "transform 180ms ease-out";
          el.style.transform = "";
          setTimeout(() => (el.style.transition = ""), 200);
        }
      }}
      onPointerCancel={(e) => {
        start.current = null;
        const el = sheet(e.currentTarget);
        if (el) el.style.transform = "";
      }}
    >
      <span className="bg-line-strong h-1.5 w-10 rounded-full" />
    </div>
  );
}

/* ---------------- Tabs (link-free, local state) ---------------- */

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number }[];
  label: string;
}) {
  const id = React.useId();
  return (
    <div
      role="tablist"
      aria-label={label}
      className="border-line bg-surface inline-flex max-w-full [scrollbar-width:none] overflow-x-auto rounded-[10px] border p-1 [&::-webkit-scrollbar]:hidden"
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative shrink-0 rounded-[7px] px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
              active ? "text-paper" : "text-ink-2 hover:text-ink",
            )}
          >
            {active ? (
              <motion.span
                layoutId={`seg-${id}`}
                className="bg-ink absolute inset-0 rounded-[7px]"
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
              />
            ) : null}
            <span className="relative">
              {o.label}
              {o.count !== undefined ? <span className={cn("tabular ml-1.5", active ? "text-paper/70" : "text-ink-3")}>{o.count}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- Animated list (rows leave smoothly when actioned) ---------------- */

export function AnimatedList({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <ul className={className}>
      <AnimatePresence initial={false}>{children}</AnimatePresence>
    </ul>
  );
}

export function AnimatedItem({ children, className, ...rest }: { children: React.ReactNode; className?: string } & React.ComponentProps<typeof motion.li>) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 24, height: 0, marginTop: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0 }}
      transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
      className={className}
      {...rest}
    >
      {children}
    </motion.li>
  );
}

/* ---------------- Stat ---------------- */

/**
 * A number with its label. Sized by its own width (a container query), not the
 * screen's, because the same card sits in wide rows and narrow five-up grids.
 */
export function Stat({ label, value, sub, href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string }) {
  const body = (
    <div className="@container" data-stat>
      <p className="text-ink-2 text-sm">{label}</p>
      <p className="font-display tabular mt-1 text-xl font-semibold [overflow-wrap:anywhere] @[11rem]:text-2xl @[16rem]:text-3xl">
        {typeof value === "string" || typeof value === "number" ? <Odometer text={String(value)} /> : value}
      </p>
      {sub ? <p className="text-ink-3 mt-0.5 text-xs @[20rem]:text-sm">{sub}</p> : null}
    </div>
  );
  return href ? (
    <a href={href} className="hover:bg-surface-2 block rounded-[10px] px-1 py-1 transition-colors">
      {body}
    </a>
  ) : (
    <div className="px-1 py-1">{body}</div>
  );
}
