import Link from "@/components/link";
import type { Metadata } from "next";
import { verifyEmail } from "@/app/actions/auth";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Confirm email", robots: { index: false } };

export default async function VerifyPage({ params }: { params: Promise<{ token: string }> }) {
  const ok = await verifyEmail((await params).token);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-5 text-center">
      <Logo href="/" />
      <h1 className="mt-8 text-2xl">{ok ? "Email confirmed" : "This link has expired"}</h1>
      <p className="text-ink-2 mt-2 max-w-sm">
        {ok
          ? "Thanks. HR+ can now send you password resets and alerts."
          : "It may have been used already. Sign in and send a new one from the banner at the top of the page."}
      </p>
      <Link href="/home" className="bg-ink text-paper mt-6 inline-flex h-9 items-center rounded-[var(--radius-control)] px-4 text-sm font-medium">
        Go to HR+
      </Link>
    </div>
  );
}
