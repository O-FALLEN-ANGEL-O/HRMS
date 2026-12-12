import type { Metadata } from "next";
import { SECURITY } from "@/lib/legal";
import { LegalPage } from "../legal-page";

export const metadata: Metadata = { title: SECURITY.title, description: SECURITY.summary, alternates: { canonical: "/security" } };

export default function Page() {
  return <LegalPage doc={SECURITY} />;
}
