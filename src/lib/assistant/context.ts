import "server-only";
import { and, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { isPeopleTeam, type CurrentUser } from "@/lib/auth";
import { getOrg, todayFor } from "@/lib/org";
import { holidaysFor, leaveBalances, pendingApprovals } from "@/lib/queries";
import { country as countryInfo } from "@/lib/countries";
import { addDays } from "@/lib/utils";
import { guideFor, personaFor, type Persona } from "./intents";

/** One thing the assistant knows, shown as a source chip when it's used. */
export type Fact = { id: string; label: string; text: string; href: string };

const {
  employees,
  leaveRequests,
  leaveTypes,
  expenses,
  payslips,
  payrollRuns,
  rosterEntries,
  shifts,
  signatureRequests,
  documents,
  tickets,
  jobs,
  candidates,
  offices,
} = schema;

/**
 * Everything the assistant may use for this person, limited to what their role
 * can already see in the app. Nothing about other people is included unless the
 * person manages them or is on the People team.
 */
export async function gatherFacts(user: CurrentUser): Promise<{ persona: Persona; facts: Fact[]; nudges: Fact[] }> {
  const db = await getDb();
  const persona = personaFor(user.role, user.reportCount);
  const [org, today] = await Promise.all([getOrg(), todayFor(user)]);
  const country = countryInfo(user.office?.country ?? org.country);
  const currency = user.office?.currency ?? org.currency;
  const weekEnd = addDays(today, 7);
  const lead = persona === "manager" || isPeopleTeam(user);

  const [balances, holidays, myLeave, myExpenses, slip, myShifts, toSign, myTickets, approvals, teamOff] = await Promise.all([
    leaveBalances(user.id, today.slice(0, 4), user.office?.country),
    holidaysFor(user.office),
    db
      .select({ r: leaveRequests, type: leaveTypes.name })
      .from(leaveRequests)
      .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
      .where(and(eq(leaveRequests.employeeId, user.id), gte(leaveRequests.endDate, today), inArray(leaveRequests.status, ["pending", "approved"])))
      .orderBy(leaveRequests.startDate)
      .limit(4),
    db
      .select()
      .from(expenses)
      .where(and(eq(expenses.employeeId, user.id), inArray(expenses.status, ["pending", "approved"])))
      .limit(6),
    db
      .select({ p: payslips, month: payrollRuns.month })
      .from(payslips)
      .innerJoin(payrollRuns, eq(payslips.runId, payrollRuns.id))
      .where(and(eq(payslips.employeeId, user.id), eq(payrollRuns.status, "finalized")))
      .orderBy(desc(payrollRuns.month))
      .limit(1),
    db
      .select({ date: rosterEntries.date, name: shifts.name, start: shifts.start, end: shifts.end })
      .from(rosterEntries)
      .leftJoin(shifts, eq(rosterEntries.shiftId, shifts.id))
      .where(and(eq(rosterEntries.employeeId, user.id), eq(rosterEntries.published, true), gte(rosterEntries.date, today), lte(rosterEntries.date, weekEnd)))
      .orderBy(rosterEntries.date),
    db
      .select({ id: signatureRequests.id, title: documents.title })
      .from(signatureRequests)
      .innerJoin(documents, eq(signatureRequests.documentId, documents.id))
      .where(and(eq(signatureRequests.signerId, user.id), eq(signatureRequests.status, "pending"))),
    db
      .select({ number: tickets.number, subject: tickets.subject, status: tickets.status })
      .from(tickets)
      .where(and(eq(tickets.requesterId, user.id), ne(tickets.status, "resolved")))
      .limit(4),
    lead ? pendingApprovals(user) : null,
    lead
      ? db
          .select({ name: employees.name, type: leaveTypes.name, end: leaveRequests.endDate })
          .from(leaveRequests)
          .innerJoin(employees, eq(leaveRequests.employeeId, employees.id))
          .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
          .where(
            and(
              eq(leaveRequests.status, "approved"),
              lte(leaveRequests.startDate, today),
              gte(leaveRequests.endDate, today),
              isPeopleTeam(user) ? sql`1=1` : eq(employees.managerId, user.id),
            ),
          )
          .limit(12)
      : [],
  ]);

  const facts: Fact[] = [];
  const nudges: Fact[] = [];
  const add = (f: Fact, nudge = false) => {
    facts.push(f);
    if (nudge) nudges.push(f);
  };

  add({
    id: "me",
    label: "Your profile",
    href: `/people/${user.id}`,
    text: `${user.name}, ${user.title}${user.departmentName ? `, ${user.departmentName}` : ""}. Office: ${user.office?.name ?? "none"} in ${country.name} (time zone ${user.office?.timezone ?? org.timezone}, pay currency ${currency}). Joined ${user.joinedOn}. Employment: ${user.employmentType.replace("_", "-")}. Role in HR+: ${persona}. Company: ${org.name}, ${org.offices.length} office(s) in ${new Set(org.offices.map((o) => o.country)).size} countries. Today is ${today}.`,
  });

  const paid = balances.filter((b) => b.entitled > 0);
  if (paid.length)
    add({
      id: "leave",
      label: "Your leave balance",
      href: "/time-off",
      text: `Leave this year (${country.name} leave types): ${paid.map((b) => `${b.name}: ${b.remaining} left of ${b.entitled} (earned ${b.earned}, carried ${b.carried}, credits ${b.credited}, used ${b.used}, pending ${b.pending})`).join("; ")}.`,
    });
  if (myLeave.length)
    add({
      id: "my-leave",
      label: "Your upcoming leave",
      href: "/time-off",
      text: `Upcoming leave: ${myLeave.map((l) => `${l.type} ${l.r.startDate} to ${l.r.endDate} (${l.r.status})`).join("; ")}.`,
    });

  const nextHolidays = holidays.filter((h) => h.date >= today).slice(0, 4);
  if (nextHolidays.length)
    add({
      id: "holidays",
      label: "Holidays at your office",
      href: "/time-off",
      text: `Next public holidays at ${user.office?.name ?? "your office"}: ${nextHolidays.map((h) => `${h.name} on ${h.date}${h.optional ? " (optional)" : ""}`).join("; ")}.`,
    });

  if (myShifts.length)
    add({
      id: "shifts",
      label: "Your shifts",
      href: "/shifts",
      text: `Published shifts for the next 7 days: ${myShifts.map((s) => (s.name ? `${s.date} ${s.name} ${s.start}–${s.end}` : `${s.date} day off`)).join("; ")}.`,
    });

  if (slip[0]) {
    const s = slip[0].p;
    add({
      id: "payslip",
      label: `Payslip ${slip[0].month}`,
      href: `/payroll/payslip/${s.id}`,
      text: `Latest payslip (${slip[0].month}, ${s.currency}): gross ${s.gross}, deductions ${s.totalDeductions} (${(JSON.parse(s.deductions) as { label: string; amount: number }[]).map((d) => `${d.label} ${d.amount}`).join(", ")}), reimbursements ${s.reimbursements}, net ${s.net}.`,
    });
  }

  if (myExpenses.length)
    add({
      id: "expenses",
      label: "Your expense claims",
      href: "/expenses",
      text: `Open expense claims: ${myExpenses.map((e) => `${e.description} ${e.amount} ${e.currency} (${e.status})`).join("; ")}.`,
    });

  if (toSign.length)
    add(
      {
        id: "sign",
        label: "Documents to sign",
        href: "/documents",
        text: `Waiting for your signature: ${toSign.map((d) => d.title).join(", ")}.`,
      },
      true,
    );

  if (myTickets.length)
    add({
      id: "tickets",
      label: "Your helpdesk tickets",
      href: "/helpdesk",
      text: `Open tickets: ${myTickets.map((t) => `#${t.number} ${t.subject} (${t.status.replace("_", " ")})`).join("; ")}.`,
    });

  if (approvals) {
    const n = approvals.leave.length + approvals.expenses.length + approvals.regularizations.length + approvals.swaps.length;
    if (n)
      add(
        {
          id: "approvals",
          label: "Waiting for your approval",
          href: "/approvals",
          text: `Waiting for your approval: ${approvals.leave.length} leave, ${approvals.expenses.length} expense, ${approvals.regularizations.length} attendance correction and ${approvals.swaps.length} shift swap request(s). Oldest: ${[
            ...approvals.leave.map((l) => `${l.name} — ${l.type} ${l.r.startDate}`),
            ...approvals.expenses.map((e) => `${e.name} — expense ${e.r.amount} ${e.r.currency}`),
          ]
            .slice(0, 4)
            .join("; ")}.`,
        },
        true,
      );
  }
  if (lead)
    add({
      id: "team-off",
      label: isPeopleTeam(user) ? "Who's off today" : "Your team today",
      href: "/time-off",
      text: teamOff.length
        ? `Off today: ${teamOff.map((p) => `${p.name} (${p.type}, back after ${p.end})`).join("; ")}.`
        : `Nobody ${isPeopleTeam(user) ? "in the company" : "in your team"} is on approved leave today.`,
    });

  if (isPeopleTeam(user)) {
    const [byCountry, drafts, openTickets, pendingSigs] = await Promise.all([
      db
        .select({ country: offices.country, n: sql<number>`count(*)` })
        .from(employees)
        .leftJoin(offices, eq(employees.officeId, offices.id))
        .where(ne(employees.status, "exited"))
        .groupBy(offices.country),
      db.select({ month: payrollRuns.month, country: payrollRuns.country }).from(payrollRuns).where(eq(payrollRuns.status, "draft")),
      db.$count(tickets, ne(tickets.status, "resolved")),
      db.$count(signatureRequests, eq(signatureRequests.status, "pending")),
    ]);
    const missingFx = org.currencies.filter((c) => c !== org.currency && !org.fx[c]);
    add({
      id: "company",
      label: "Company overview",
      href: "/analytics",
      text: `Headcount by country: ${byCountry.map((r) => `${r.country ?? "no office"} ${r.n}`).join(", ")}. Reporting currency ${org.currency}. Open helpdesk tickets: ${openTickets}. Unsigned document requests: ${pendingSigs}.${drafts.length ? ` Payroll drafts not finalised: ${drafts.map((d) => `${d.country} ${d.month}`).join(", ")}.` : ""}${missingFx.length ? ` Missing exchange rates for: ${missingFx.join(", ")}.` : ""}${org.setupDone ? "" : " Company setup is not finished."}`,
    });
    if (drafts.length || missingFx.length || !org.setupDone)
      nudges.push({
        id: "company",
        label: !org.setupDone ? "Finish setup" : drafts.length ? "Payroll drafts waiting" : "Exchange rates missing",
        href: !org.setupDone ? "/setup" : drafts.length ? "/payroll" : "/settings",
        text: "",
      });
  }

  if (persona === "recruiter" || isPeopleTeam(user)) {
    const open = await db
      .select({ title: jobs.title, n: sql<number>`(select count(*) from ${candidates} where ${candidates.jobId} = ${jobs.id})` })
      .from(jobs)
      .where(eq(jobs.status, "open"));
    if (open.length)
      add({ id: "jobs", label: "Open jobs", href: "/recruitment", text: `Open jobs: ${open.map((j) => `${j.title} (${j.n} candidates)`).join("; ")}.` });
  }

  return { persona, facts, nudges };
}

export function guideText(persona: Persona) {
  return guideFor(persona)
    .map((g) => `### ${g.title}\n${g.body}`)
    .join("\n\n");
}
