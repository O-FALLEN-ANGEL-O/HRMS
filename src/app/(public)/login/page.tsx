import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { LiquidAuth } from "../liquid-auth";
import { signupOptions } from "../signup-options";

export const metadata: Metadata = { title: "Sign in", description: "Sign in to HR+ with your work email.", alternates: { canonical: "/login" } };

export default async function LoginPage() {
  const user = await getCurrentUser().catch(() => null);
  if (user) redirect("/home");
  return <LiquidAuth initial="signin" signup={await signupOptions()} />;
}
