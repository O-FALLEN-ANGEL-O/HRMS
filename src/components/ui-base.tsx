"use client";

/*
 * The lightest UI primitives (no dialogs, no animation library), split out so
 * pages like the landing page can use them without pulling in the rest of ui.tsx.
 */
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { useFormStatus } from "react-dom";
import { cn, initials } from "@/lib/utils";
import { SlowBusy } from "./busy";

/* ---------------- Button ---------------- */

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-[background,color,border,transform,box-shadow] duration-150 disabled:pointer-events-none disabled:opacity-50 active:translate-y-px [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-ink text-paper hover:bg-ink/90",
        accent: "bg-marigold text-on-marigold hover:brightness-105 shadow-[0_1px_0_rgb(0_0_0/0.08)]",
        outline: "border border-line-strong bg-surface text-ink hover:bg-surface-2",
        ghost: "text-ink-2 hover:bg-surface-2 hover:text-ink",
        approve: "bg-teal text-on-teal hover:brightness-110",
        danger: "border border-rose/40 text-rose hover:bg-rose-soft",
      },
      size: {
        sm: "h-8 rounded-[7px] px-3 text-[0.8125rem]",
        md: "h-9 rounded-[var(--radius-control)] px-4 text-sm",
        lg: "h-11 rounded-[10px] px-5 text-[0.95rem]",
        icon: "size-9 rounded-[var(--radius-control)]",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
Button.displayName = "Button";

/** Submit button that shows a spinner while its form's action is pending. */
export function SubmitButton({ children, pendingLabel, ...props }: ButtonProps & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <>
      <Button type="submit" disabled={pending || props.disabled} aria-busy={pending} {...props}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {pending && pendingLabel ? pendingLabel : children}
      </Button>
      {/* Anything slower than a moment gets the animated "still working" card. */}
      <SlowBusy pending={pending} label={pendingLabel} />
    </>
  );
}

/* ---------------- Avatar ---------------- */

export function Avatar({ name, hue, size = 36, className }: { name: string; hue: number; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("font-display inline-grid shrink-0 place-items-center rounded-full font-semibold select-none", className)}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, size * 0.36),
        background: `oklch(0.9 0.06 ${hue})`,
        color: `oklch(0.32 0.09 ${hue})`,
      }}
    >
      {initials(name)}
    </span>
  );
}
