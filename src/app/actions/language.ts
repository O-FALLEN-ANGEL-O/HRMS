"use server";

import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { getCurrentUser } from "@/lib/auth";
import { isLang, LANG_COOKIE } from "@/lib/i18n/core";

export async function setLanguage(lang: string) {
  if (!isLang(lang)) return;
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  const user = await getCurrentUser().catch(() => null);
  if (user) {
    const db = await getDb();
    await db.update(schema.employees).set({ language: lang }).where(eq(schema.employees.id, user.id));
  }
}
