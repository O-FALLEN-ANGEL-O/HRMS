import type { Metadata } from "next";
import { PRIVACY } from "@/lib/legal";
import { LegalPage } from "../legal-page";

export const metadata: Metadata = { title: PRIVACY.title, description: PRIVACY.summary, alternates: { canonical: "/privacy" } };

export default function Page() {
  return <LegalPage doc={PRIVACY} />;
}
