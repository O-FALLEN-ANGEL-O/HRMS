import "server-only";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { randomToken } from "./utils";

/**
 * Creates a one-time link for someone to set their password, valid 14 days.
 * Callers must check the viewer may do this (People team only).
 */
export async function issueAccessLink(orgId: string, employeeId: string) {
  const db = await getDb();
  const token = randomToken(20);
  await db
    .update(schema.employees)
    .set({ inviteToken: token, inviteExpiresAt: new Date(Date.now() + 14 * 86_400_000).toISOString() })
    .where(eq(schema.employees.id, employeeId));
  return `${await baseUrl()}/invite/${orgId}.${token}`;
}

export async function baseUrl() {
  const host = (await headers()).get("host") ?? "hr.praxel.space";
  return `${host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https"}://${host}`;
}
