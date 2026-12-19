import "server-only";
import { cache } from "react";
import { currentOrgId, getDb, schema } from "@/db/client";
import { cached, purge } from "./cache";
import { parseWeekend } from "./countries";
import { makeFmt, type FmtConfig } from "./format";
import { getCurrentUser } from "./auth";
import { getLang } from "./i18n/server";
import { intlLocale } from "./i18n/core";
import { safeJson, todayIn } from "./utils";

export type Office = typeof schema.offices.$inferSelect & { weekendDays: number[] };

/** The signed-in company's settings and offices. Cached per request. */
export const getOrg = cache(async () => {
  const db = await getDb();
  const orgId = (await currentOrgId()) ?? "none";
  // Settings and offices are read on every page but change rarely: shared cache for 30 seconds,
  // purged whenever an admin saves (purgeOrgConfig).
  const [settingsRows, officeRows] = await cached(configKey(orgId), 30, () =>
    Promise.all([db.select().from(schema.orgSettings).limit(1), db.select().from(schema.offices).orderBy(schema.offices.name)]),
  );
  const s = settingsRows[0];
  if (!s) throw new Error("Company not found");
  const offices: Office[] = officeRows.map((o) => ({ ...o, weekendDays: parseWeekend(o.weekend) }));
  return {
    ...s,
    fx: safeJson<Record<string, number>>(s.fxRates, {}),
    flags: safeJson<{ shifts?: boolean; documents?: boolean; timesheets?: boolean; learning?: boolean }>(s.features, {}),
    offices,
    officeById: new Map(offices.map((o) => [o.id, o])),
    /** Countries with at least one office, HQ country first. */
    countries: [...new Set([s.country, ...offices.map((o) => o.country)])],
    currencies: [...new Set([s.currency, ...offices.map((o) => o.currency)])],
  };
});

export type Org = Awaited<ReturnType<typeof getOrg>>;

/** Formatting config for the signed-in viewer: company locale, their office's currency and zone. */
export const getFmtConfig = cache(async (): Promise<FmtConfig> => {
  const [org, user, lang] = await Promise.all([getOrg(), getCurrentUser(), getLang()]);
  const office = user?.office;
  return {
    locale: intlLocale(lang, org.locale, office?.country ?? org.country),
    currency: office?.currency ?? org.currency,
    timeZone: office?.timezone ?? org.timezone,
    baseCurrency: org.currency,
    weekend: office?.weekend ?? [0, 6],
    weekStart: org.weekStart,
  };
});

export const getFmt = cache(async () => makeFmt(await getFmtConfig()));

/** Today in the viewer's office time zone. */
export async function today() {
  return (await getFmt()).today();
}

/** A person's time zone: their office's, else the company's. */
export async function zoneOf(user: { office: { timezone: string } | null }) {
  return user.office?.timezone ?? (await getOrg()).timezone;
}

/** Today's date where a person works. */
export async function todayFor(user: { office: { timezone: string } | null }) {
  return todayIn(await zoneOf(user));
}

/** Currency a person is paid and reimbursed in. */
export async function currencyOf(user: { office: { currency: string } | null }) {
  return user.office?.currency ?? (await getOrg()).currency;
}

const configKey = (orgId: string) => `org:${orgId}:config`;

/** Call after changing company settings or offices so every page sees it at once. */
export async function purgeOrgConfig() {
  const orgId = await currentOrgId();
  if (orgId) await purge(configKey(orgId));
}
