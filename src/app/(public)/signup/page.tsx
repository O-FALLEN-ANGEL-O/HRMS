import type { Metadata } from "next";
import { LiquidAuth } from "../liquid-auth";
import { signupOptions } from "../signup-options";

export const metadata: Metadata = { title: "Set up your company" };

export default async function SignupPage() {
  return <LiquidAuth initial="signup" signup={await signupOptions()} />;
}
