import "server-only";
import type { BatchItem } from "drizzle-orm/batch";
import { insertChunks, schema, type Db } from "@/db/client";
import { country as countryInfo } from "./countries";
import { DEFAULT_POLICIES, holidayPreset, INDUSTRIES, leavePreset, SHIFT_PRESETS, type Industry } from "./company-presets";
import { presetFor } from "./payroll/presets";
import { newId } from "./utils";

const OFFER = `Offer of employment

Dear {{employee.name}},

We are delighted to offer you the position of {{employee.title}} at {{company.name}}, based at our {{office.name}} office, starting on {{employee.joinedOn}}.

Your annual salary will be {{salary.annual}}, paid monthly in {{salary.currency}}. You will report to {{manager.name}}.

Please sign below to accept this offer.

{{company.name}}`;

const NDA = `Confidentiality agreement

This agreement is between {{company.name}} and {{employee.name}} ({{employee.title}}).

1. You will keep confidential all non-public information about the company, its customers and its people that you learn through your work.
2. You will use it only to do your job and return or delete it when you leave.
3. These obligations continue for three years after your employment ends.

Signed electronically on {{today}}.`;

/** Statements that add an office and, if its country is new to the company, that country's leave types, holidays and payroll rules. */
export function officeStatements(
  db: Db,
  input: { id?: string; name: string; city: string; country: string; timezone?: string; currency?: string; weekend?: number[]; isHq?: boolean; hue?: number },
  opts: { newCountry: boolean },
): { id: string; statements: BatchItem<"sqlite">[] } {
  const c = countryInfo(input.country);
  const id = input.id ?? newId("off");
  const statements: BatchItem<"sqlite">[] = [
    db.insert(schema.offices).values({
      id,
      name: input.name,
      city: input.city,
      country: c.code,
      timezone: input.timezone ?? c.timezone,
      currency: input.currency ?? c.currency,
      weekend: (input.weekend ?? c.weekend).join(","),
      isHq: input.isHq ?? false,
      hue: input.hue ?? Math.floor(Math.random() * 360),
    }),
  ];
  if (opts.newCountry) {
    const leave = leavePreset(c.code);
    if (leave.length)
      statements.push(
        db
          .insert(schema.leaveTypes)
          .values(leave.map((t) => ({ id: newId("lt"), name: t.name, code: t.code, annualQuota: t.annualQuota, paid: t.paid, country: c.code, hue: t.hue }))),
      );
    const hol = holidayPreset(c.code);
    if (hol.length)
      statements.push(
        ...insertChunks(
          db,
          schema.holidays,
          hol.map(([date, name, optional]) => ({ id: newId("hol"), date, name, optional: !!optional, country: c.code, officeId: null })),
        ),
      );
    statements.push(
      db
        .insert(schema.payrollRules)
        .values({ country: c.code, rules: JSON.stringify(presetFor(c.code, input.currency ?? c.currency)) })
        .onConflictDoNothing(),
    );
  }
  return { id, statements };
}

export type NewCompany = {
  orgId: string;
  name: string;
  country: string;
  industry: Industry;
  size: string;
  language: string;
  admin: { id: string; name: string; email: string; passwordHash: string; title: string };
};

/** Everything a brand-new company needs, as one transaction. */
export function companyStatements(db: Db, input: NewCompany): BatchItem<"sqlite">[] {
  const c = countryInfo(input.country);
  const industry = INDUSTRIES[input.industry] ?? INDUSTRIES.other;
  const deptIds = industry.departments.map((name, i) => ({ id: newId("dep"), name, hue: (i * 57 + 200) % 360 }));
  const peopleDept = deptIds.find((d) => d.name === "People") ?? deptIds[0]!;
  const hqCity = c.timezone.split("/").pop()!.replace(/_/g, " ");
  const hq = officeStatements(db, { name: `${hqCity} HQ`, city: hqCity, country: c.code, isHq: true, hue: 222 }, { newCountry: true });
  const today = new Date().toISOString().slice(0, 10);

  const out: BatchItem<"sqlite">[] = [
    db.insert(schema.orgSettings).values({
      id: "org",
      orgId: input.orgId,
      name: input.name,
      industry: input.industry,
      size: input.size,
      country: c.code,
      currency: c.currency,
      timezone: c.timezone,
      locale: c.locale,
      language: input.language,
      weekStart: c.weekend.includes(5) ? 6 : c.code === "US" ? 0 : 1,
      fxRates: "{}",
      setupStep: 1,
      setupDone: false,
      features: JSON.stringify({ shifts: industry.shifts, documents: true }),
      isDemo: false,
    }),
    ...hq.statements,
    db.insert(schema.departments).values(deptIds),
    db.insert(schema.employees).values({
      id: input.admin.id,
      code: "E001",
      name: input.admin.name,
      email: input.admin.email.toLowerCase(),
      role: "admin",
      title: input.admin.title,
      departmentId: peopleDept.id,
      officeId: hq.id,
      location: c.name,
      status: "active",
      joinedOn: today,
      hue: 200,
      language: input.language,
      passwordHash: input.admin.passwordHash,
    }),
    db.insert(schema.policies).values(DEFAULT_POLICIES(input.name).map((p) => ({ id: newId("pol"), ...p }))),
    db.insert(schema.documentTemplates).values([
      { id: newId("tpl"), name: "Offer letter", kind: "offer", body: OFFER },
      { id: newId("tpl"), name: "Confidentiality agreement", kind: "contract", body: NDA },
    ]),
  ];
  if (industry.shifts) {
    out.push(
      db
        .insert(schema.shifts)
        .values(
          SHIFT_PRESETS.map((s) => ({ id: newId("sh"), name: s.name, code: s.code, start: s.start, end: s.end, breakMinutes: s.breakMinutes, hue: s.hue })),
        ),
    );
  }
  return out;
}
