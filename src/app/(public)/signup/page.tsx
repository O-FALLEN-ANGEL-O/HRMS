import type { Metadata } from "next";
import { LiquidAuth } from "../liquid-auth";
import { signupOptions } from "../signup-options";

export const metadata: Metadata = {
  title: "Set up your company",
  description: "Create your company on HR+ in five minutes. Free for up to 10 people.",
  alternates: { canonical: "/signup" },
};

export default async function SignupPage() {
  return <LiquidAuth initial="signup" signup={await signupOptions()} />;
}
