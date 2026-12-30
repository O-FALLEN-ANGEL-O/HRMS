import "server-only";
import { callSignal } from "./deadline";
import { getEnv } from "@/db/client";

/**
 * Cloudflare Turnstile, the privacy-friendly human check. On when TURNSTILE_SITE_KEY (a var) and
 * TURNSTILE_SECRET (a secret) are set; until then forms work without it and rely on rate limits.
 */
export async function turnstileSiteKey(): Promise<string | null> {
  const env = (await getEnv()) as unknown as { TURNSTILE_SITE_KEY?: string; TURNSTILE_SECRET?: string };
  return env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET ? env.TURNSTILE_SITE_KEY : null;
}

export async function humanCheck(token: FormDataEntryValue | null | undefined, ip: string): Promise<boolean> {
  const env = (await getEnv()) as unknown as { TURNSTILE_SECRET?: string; TURNSTILE_SITE_KEY?: string };
  if (!env.TURNSTILE_SECRET || !env.TURNSTILE_SITE_KEY) return true;
  if (typeof token !== "string" || !token || token.length > 4096) return false;
  const body = new FormData();
  body.append("secret", env.TURNSTILE_SECRET);
  body.append("response", token);
  if (ip !== "local") body.append("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: callSignal(8000) }).catch(
    () => null,
  );
  const json = (await res?.json().catch(() => null)) as { success?: boolean } | null;
  return !!json?.success;
}
