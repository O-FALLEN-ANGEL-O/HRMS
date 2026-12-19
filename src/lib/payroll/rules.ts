import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { PayrollRules } from "./engine";
import { presetFor } from "./presets";

/** The company's rules for a country: its saved copy, else the built-in preset. */
export async function rulesFor(country: string, currency: string): Promise<PayrollRules> {
  const db = await getDb();
  const row = await db.query.payrollRules.findFirst({ where: eq(schema.payrollRules.country, country) });
  return row ? (JSON.parse(row.rules) as PayrollRules) : presetFor(country, currency);
}
