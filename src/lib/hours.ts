/** Hours as people type them, shared by the timesheet grid and the server. */

/** Parse "7.5", "7:30", "7h30", "45m" into minutes; null for blank, NaN for junk. */
export function parseHours(raw: string): number | null {
  const s = raw.trim().toLowerCase().replace(",", ".");
  if (!s) return null;
  let m = s.match(/^(\d{1,2})[:h](\d{1,2})m?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = s.match(/^(\d{1,3})m$/);
  if (m) return Number(m[1]);
  m = s.match(/^(\d{1,2}(?:\.\d{1,2})?)h?$/);
  if (m) return Math.round(Number(m[1]) * 60);
  return NaN;
}

export const fmtMinutes = (n: number) => (n ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}` : "");
