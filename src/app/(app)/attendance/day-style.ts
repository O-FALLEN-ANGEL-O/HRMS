import type { DayState } from "@/lib/calendar";

/** Colours and labels for calendar days, shared by the personal and team calendars. */
export const DAY_STYLE: Record<DayState, { cls: string; label: string; short: string }> = {
  office: { cls: "bg-teal text-on-teal", label: "Present", short: "P" },
  remote: { cls: "bg-sky text-white dark:text-[#0c1a33]", label: "Remote", short: "R" },
  field: { cls: "bg-sky/70 text-white", label: "Field", short: "F" },
  half: { cls: "bg-[linear-gradient(135deg,var(--color-teal)_50%,var(--color-sky-soft)_50%)] text-on-teal", label: "Half day", short: "½" },
  leave: { cls: "bg-sky-soft text-sky", label: "Leave", short: "L" },
  holiday: { cls: "bg-marigold-soft text-marigold-ink", label: "Holiday", short: "H" },
  missing: { cls: "bg-rose-soft text-rose", label: "Absent", short: "A" },
  partial: { cls: "border border-rose bg-rose-soft/50 text-rose", label: "No clock-out", short: "!" },
  weekend: { cls: "text-ink-3 bg-[repeating-linear-gradient(135deg,transparent_0_5px,var(--surface-2)_5px_6px)]", label: "Week off", short: "W" },
  none: { cls: "text-ink-3/50", label: "Before joining", short: "" },
  future: { cls: "bg-surface-2 text-ink-2", label: "Upcoming", short: "" },
};
