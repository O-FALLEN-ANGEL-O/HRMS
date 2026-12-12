import type { Metadata } from "next";
import { COOKIES } from "@/lib/legal";
import { LegalPage } from "../legal-page";

export const metadata: Metadata = { title: COOKIES.title, description: COOKIES.summary, alternates: { canonical: "/cookies" } };

export default function Page() {
  return <LegalPage doc={COOKIES} />;
}
