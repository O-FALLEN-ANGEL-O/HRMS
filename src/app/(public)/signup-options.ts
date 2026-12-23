import "server-only";
import { headers } from "next/headers";
import { COUNTRIES } from "@/lib/countries";
import { COMPANY_SIZES, INDUSTRIES } from "@/lib/company-presets";
import type { SignupOptions } from "./liquid-auth";
import { turnstileSiteKey } from "@/lib/turnstile";

export async function signupOptions(): Promise<SignupOptions> {
  // Cloudflare tells us the visitor's country; use it as the default.
  const guess = (await headers()).get("cf-ipcountry") ?? "IN";
  return {
    defaultCountry: COUNTRIES.some((c) => c.code === guess) ? guess : "IN",
    countries: COUNTRIES.map((c) => ({ code: c.code, name: c.name, flag: c.flag })),
    industries: Object.entries(INDUSTRIES).map(([k, v]) => ({ key: k, label: v.label })),
    sizes: [...COMPANY_SIZES],
    turnstile: await turnstileSiteKey(),
  };
}
