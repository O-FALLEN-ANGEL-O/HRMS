import type { Metadata } from "next";
import { TERMS } from "@/lib/legal";
import { LegalPage } from "../legal-page";

export const metadata: Metadata = { title: TERMS.title, description: TERMS.summary, alternates: { canonical: "/terms" } };

export default function Page() {
  return <LegalPage doc={TERMS} />;
}
