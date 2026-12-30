import "server-only";
import { z } from "zod";
import { ForbiddenError } from "./auth";
import { getT } from "./i18n/server";
import type { T } from "./i18n/core";
import { isTimeout } from "./deadline";

/** Someone else saved the record first: their version number and the values they saved. */
export type Conflict = { version: number; theirs: Record<string, string> };
export type ActionResult<D = undefined> =
  | { ok: true; message?: string; data?: D }
  | { ok: false; error: string; fieldErrors?: Record<string, string>; conflict?: Conflict };

export class UserError extends Error {}

/** Runs a server action body and turns expected failures into a result object. */
export async function run<D>(fn: (t: T) => Promise<{ message?: string; data?: D } | void>): Promise<ActionResult<D>> {
  const t = await getT();
  try {
    const r = (await fn(t)) ?? {};
    return { ok: true, ...r };
  } catch (err) {
    // Out of time (the request's budget) or a slow outside service: say so plainly.
    if (isTimeout(err))
      return { ok: false, error: "This took too long, so we stopped it. It may not have finished: check, then try again in a minute." };
    if (err instanceof z.ZodError) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of err.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
      return { ok: false, error: t(Object.values(fieldErrors)[0] ?? "Check the highlighted fields."), fieldErrors };
    }
    if (err instanceof UserError && "theirs" in err && "version" in err)
      return { ok: false, error: err.message, conflict: { version: err.version as number, theirs: err.theirs as Record<string, string> } };
    if (err instanceof UserError || err instanceof ForbiddenError) return { ok: false, error: err.message };
    // Signed out mid-form (session expired, or signed out in another tab): say so instead of jumping
    // to the sign-in page, so what they typed survives. They sign in in another tab and press Save again.
    if (err && typeof err === "object" && "digest" in err && /^NEXT_REDIRECT;[^;]*;\/login;/.test(String((err as { digest: unknown }).digest)))
      return { ok: false, error: t("You were signed out. Sign in again in another tab, then come back and save. What you typed is still here.") };
    // Let Next.js redirects and notFound propagate.
    if (
      err &&
      typeof err === "object" &&
      "digest" in err &&
      typeof (err as { digest: unknown }).digest === "string" &&
      String((err as { digest: string }).digest).startsWith("NEXT_")
    )
      throw err;
    console.error("action failed", err);
    return { ok: false, error: t("Something went wrong saving that. Try again in a moment.") };
  }
}

export const formObject = (fd: FormData) => Object.fromEntries([...fd.entries()].map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));

export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");
export const timeStr = z.string().regex(/^\d{2}:\d{2}$/, "Enter a time like 09:30.");
