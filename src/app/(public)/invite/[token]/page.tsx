import type { Metadata } from "next";
import { and, eq, gt } from "drizzle-orm";
import { orgDb, schema, validOrgId } from "@/db/client";
import { InviteForm } from "./form";

export const metadata: Metadata = { title: "Set your password", robots: { index: false, follow: false } };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [orgId, secret] = decodeURIComponent(token).split(".");
  let who: { name: string; company: string; email: string } | null = null;
  if (validOrgId(orgId) && secret && /^[a-z0-9]{10,64}$/.test(secret)) {
    try {
      const db = await orgDb(orgId);
      const [emp, org] = await Promise.all([
        db.query.employees.findFirst({ where: and(eq(schema.employees.inviteToken, secret), gt(schema.employees.inviteExpiresAt, new Date().toISOString())) }),
        db.query.orgSettings.findFirst(),
      ]);
      if (emp && org) who = { name: emp.name, company: org.name, email: emp.email };
    } catch {
      who = null;
    }
  }
  return <InviteForm token={`${orgId}.${secret}`} who={who} />;
}
