import type { Metadata } from "next";
import { REFUNDS } from "@/lib/legal";
import { LegalPage } from "../legal-page";

export const metadata: Metadata = { title: REFUNDS.title, description: REFUNDS.summary, alternates: { canonical: "/refunds" } };

export default function Page() {
  return <LegalPage doc={REFUNDS} />;
}
