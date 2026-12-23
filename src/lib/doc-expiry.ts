/** Days before a document runs out when HR+ starts warning. */
export const EXPIRY_WARN_DAYS = 60;
/** Reminder days: how many days before expiry a notification goes out (0 = the day it expires). */
export const EXPIRY_REMIND_AT = [60, 30, 7, 0] as const;

export type ExpiryState = { days: number; tone: "bad" | "warn" | "good" };

/** How far a document is from expiring, counted in whole days from `today` (both YYYY-MM-DD). */
export function expiryState(expiresOn: string | null | undefined, today: string): ExpiryState | null {
  if (!expiresOn) return null;
  const days = Math.round((Date.parse(expiresOn) - Date.parse(today)) / 86_400_000);
  return { days, tone: days < 0 ? "bad" : days <= EXPIRY_WARN_DAYS ? "warn" : "good" };
}
