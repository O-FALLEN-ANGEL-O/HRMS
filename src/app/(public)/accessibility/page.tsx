import type { Metadata } from "next";
import { ACCESSIBILITY } from "@/lib/legal";
import { LegalPage } from "../legal-page";

export const metadata: Metadata = { title: ACCESSIBILITY.title, description: ACCESSIBILITY.summary, alternates: { canonical: "/accessibility" } };

export default function Page() {
  return <LegalPage doc={ACCESSIBILITY} />;
}
