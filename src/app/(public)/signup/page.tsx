import type { Metadata } from "next";
import { headers } from "next/headers";
import { COUNTRIES } from "@/lib/countries";
import { INDUSTRIES, COMPANY_SIZES } from "@/lib/company-presets";
import { SignupForm } from "./form";

export const metadata: Metadata = { title: "Set up your company" };

export default async function SignupPage() {
  // Cloudflare tells us the visitor's country; use it as the default.
  const guess = (await headers()).get("cf-ipcountry") ?? "IN";
  const country = COUNTRIES.some((c) => c.code === guess) ? guess : "IN";
  return (
    <SignupForm
      defaultCountry={country}
      countries={COUNTRIES.map((c) => ({ code: c.code, name: c.name, flag: c.flag }))}
      industries={Object.entries(INDUSTRIES).map(([k, v]) => ({ key: k, label: v.label }))}
      sizes={[...COMPANY_SIZES]}
    />
  );
}
