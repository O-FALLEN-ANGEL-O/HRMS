import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { rustWorkingDays } from "./core-wasm";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function newId(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

export function randomToken(bytes = 24) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return [...b]
    .map((x) => x.toString(36).padStart(2, "0"))
    .join("")
    .slice(0, bytes * 2);
}

/* ---- Dates. Date strings are YYYY-MM-DD; instants are ISO strings in UTC. ---- */

/** Today's date in a time zone, as YYYY-MM-DD. */
export function todayIn(timeZone: string, at: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** Minutes past local midnight in a time zone. */
export function minutesIn(timeZone: string, at: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

/** UTC offset of a time zone at a moment, in minutes (e.g. 330 for India). */
export function tzOffsetMinutes(timeZone: string, at: Date = new Date()): number {
  const local = new Date(at.toLocaleString("en-US", { timeZone }));
  const utc = new Date(at.toLocaleString("en-US", { timeZone: "UTC" }));
  return Math.round((local.getTime() - utc.getTime()) / 60_000);
}

/** The instant of a local wall-clock time (date + HH:MM) in a time zone, as an ISO string. */
export function zonedIso(date: string, time: string, timeZone: string): string {
  const [h, m] = time.split(":").map(Number) as [number, number];
  const guess = new Date(`${date}T00:00:00Z`);
  guess.setUTCMinutes(h * 60 + m);
  const offset = tzOffsetMinutes(timeZone, guess);
  return new Date(guess.getTime() - offset * 60_000).toISOString();
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export const dayOfWeek = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export function isWeekend(date: string, weekend: number[] = [0, 6]): boolean {
  return weekend.includes(dayOfWeek(date));
}

/** Working days in [start, end], skipping the weekend and the given holidays. Counted by the Rust core when loaded. */
export function workingDays(start: string, end: string, holidays: string[] = [], weekend: number[] = [0, 6]): number {
  return rustWorkingDays(start, end, holidays, weekend) ?? workingDaysTs(start, end, holidays, weekend);
}

export function workingDaysTs(start: string, end: string, holidays: string[] = [], weekend: number[] = [0, 6]): number {
  let count = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (!isWeekend(d, weekend) && !holidays.includes(d)) count++;
  }
  return count;
}

/** First day of the week containing `date`. */
export function startOfWeek(date: string, weekStart = 1): string {
  const diff = (dayOfWeek(date) - weekStart + 7) % 7;
  return addDays(date, -diff);
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function plural(n: number, word: string, pluralWord = `${word}s`) {
  return `${n} ${n === 1 ? word : pluralWord}`;
}

export function quarterLabel(date: string) {
  const m = Number(date.slice(5, 7));
  return `Q${Math.ceil(m / 3)} ${date.slice(0, 4)}`;
}

export function prevMonth(m: string) {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
}

export function slugify(s: string) {
  return (
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "company"
  );
}

export function safeJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}
