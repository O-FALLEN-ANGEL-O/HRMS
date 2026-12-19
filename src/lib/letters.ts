import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { LetterKind } from "@/db/schema";
import { getFmt, getOrg } from "./org";
import { sha256Hex } from "./password";
import { newId } from "./utils";

export const LETTER_INFO: Record<LetterKind, { label: string; blurb: string; instant: boolean; pay: boolean }> = {
  employment: {
    label: "Employment verification",
    blurb: "Confirms you work here, your title and start date. For banks, landlords, embassies.",
    instant: true,
    pay: false,
  },
  address: { label: "Address proof", blurb: "Confirms the address we have on file for you.", instant: true, pay: false },
  salary: { label: "Salary certificate", blurb: "Your current annual pay, for loans or visas. HR checks and issues it.", instant: false, pay: true },
  visa: { label: "Visa / travel support", blurb: "Supports a visa application for business or personal travel. HR issues it.", instant: false, pay: false },
  noc: { label: "No-objection certificate", blurb: "States the company has no objection to the purpose you give. HR issues it.", instant: false, pay: false },
  experience: { label: "Experience letter", blurb: "Your roles and dates here, usually when leaving. HR issues it.", instant: false, pay: false },
};

type Emp = typeof schema.employees.$inferSelect;

/** Plain-text letter on the company's letterhead. Facts come only from records, never from the request text. */
export async function letterText(kind: LetterKind, emp: Emp, req: { addressedTo: string | null; purpose: string }, signer: { name: string; title: string }) {
  const db = await getDb();
  const [org, fmt] = await Promise.all([getOrg(), getFmt()]);
  const office = emp.officeId ? await db.query.offices.findFirst({ where: eq(schema.offices.id, emp.officeId) }) : null;
  const pay = kind === "salary" ? await db.query.salaryStructures.findFirst({ where: eq(schema.salaryStructures.employeeId, emp.id) }) : null;
  const long = (d: string) => fmt.date(d, { day: "numeric", month: "long", year: "numeric" });
  const today = long(fmt.today());
  const pronoun = emp.name.split(" ")[0];
  const exited = emp.status === "exited";
  const body: Record<LetterKind, string[]> = {
    employment: [
      `This is to confirm that ${emp.name} (employee ID ${emp.code}) has been employed with ${org.name} since ${long(emp.joinedOn)} and currently works as ${emp.title}${office ? ` at our ${office.city} office` : ""}.`,
      `${pronoun} is a full-time employee in good standing.`,
    ],
    address: [
      `This is to confirm that ${emp.name} (employee ID ${emp.code}) is employed with ${org.name} as ${emp.title}.`,
      emp.address ? `The residential address on our records is: ${emp.address}.` : "We do not have a residential address on record for this employee.",
    ],
    salary: [
      `This is to certify that ${emp.name} (employee ID ${emp.code}) has been employed with ${org.name} since ${long(emp.joinedOn)} as ${emp.title}.`,
      pay
        ? `${pronoun}'s current gross annual pay is ${fmt.money(pay.annualPay, pay.currency)}, effective ${long(pay.effectiveFrom)}.`
        : "Pay details are not on record.",
    ],
    visa: [
      `This is to confirm that ${emp.name} (employee ID ${emp.code}) is employed with ${org.name} as ${emp.title} since ${long(emp.joinedOn)}.`,
      `We support ${pronoun}'s application for travel for the following purpose: ${req.purpose}. ${pronoun} is expected to return to work at the end of the trip, and ${pronoun}'s position will be held during this time.`,
    ],
    noc: [
      `This is to confirm that ${emp.name} (employee ID ${emp.code}) is employed with ${org.name} as ${emp.title}.`,
      `The company has no objection to the following: ${req.purpose}.`,
    ],
    experience: [
      `This is to certify that ${emp.name} (employee ID ${emp.code}) ${exited ? "worked" : "has been working"} with ${org.name} from ${long(emp.joinedOn)}${exited ? "" : " to date"}, most recently as ${emp.title}.`,
      `During this time ${pronoun} was a valued member of the team. We wish ${pronoun} every success.`,
    ],
  };
  return [
    org.name,
    office ? `${office.name}, ${office.city}, ${office.country}` : "",
    today,
    "",
    req.addressedTo ? `To: ${req.addressedTo}` : "To whom it may concern",
    "",
    `Subject: ${LETTER_INFO[kind].label}`,
    "",
    ...body[kind].flatMap((p) => [p, ""]),
    "This letter is issued at the employee's request and can be verified with the People team.",
    "",
    signer.name,
    `${signer.title}, ${org.name}`,
  ]
    .filter((l, i, a) => !(l === "" && a[i - 1] === ""))
    .join("\n");
}

/** Generates the letter as a document on the employee's file and marks the request issued. */
export async function issue(requestId: string, by: { id: string; name: string; title: string }) {
  const db = await getDb();
  const req = await db.query.letterRequests.findFirst({ where: eq(schema.letterRequests.id, requestId) });
  if (!req) throw new Error("letter request not found");
  const emp = (await db.query.employees.findFirst({ where: eq(schema.employees.id, req.employeeId) }))!;
  const text = await letterText(req.kind, emp, req, by);
  const docId = newId("doc");
  await db.insert(schema.documents).values({
    id: docId,
    title: `${LETTER_INFO[req.kind].label} — ${emp.name}`,
    kind: "certificate",
    employeeId: emp.id,
    uploadedBy: by.id,
    mime: "text/plain",
    size: new TextEncoder().encode(text).length,
    body: text,
    sha256: await sha256Hex(text),
    audience: "employee",
    containsPay: LETTER_INFO[req.kind].pay,
  });
  await db
    .update(schema.letterRequests)
    .set({ status: "issued", documentId: docId, decidedBy: by.id, decidedAt: new Date().toISOString() })
    .where(eq(schema.letterRequests.id, requestId));
  return docId;
}
