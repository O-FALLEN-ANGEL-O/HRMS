import { OPERATOR } from "./legal";

/**
 * Public facts about HR+, in one place: the landing FAQ, the structured data (JSON-LD)
 * and llms.txt all read from here, so search engines, AI answer engines and people
 * get the same, checkable answers. Keep every line true; update when features change.
 */

export const SITE_UPDATED = "2026-12-19";

export const SUMMARY =
  "HR+ is web-based HR software for companies of 5 to 5,000 people in any country. It covers people records, attendance with a colour-coded calendar, shifts, time off, local payroll, raises and pay bands, timesheets, learning, documents with e-signatures, HR letters, hiring, reviews, a company feed and an HR assistant.";

export const FEATURES: string[] = [
  "Employee directory, org chart, onboarding and exit checklists",
  "Attendance: clock in with optional geofence and selfie, colour-coded month calendar, corrections, team calendar",
  "Shifts and rosters with swap requests",
  "Time off with accrual, carry-forward, sandwich rule, comp-off and holiday calendars per office",
  "Payroll for India, United States, United Kingdom, United Arab Emirates and Singapore, with payslips, arrears, loans, final settlement and year-end tax statements (Form 16, W-2, P60)",
  "Pay privacy: salary visible only to the person, managers above them and HR with compensation access",
  "Raises, promotions, pay bands with compa-ratio and merit review cycles with budget and fairness checks",
  "Timesheets against projects with manager approval",
  "Learning: courses, required training with due dates and renewals, completion reports",
  "Self-service HR letters: employment, address, salary, visa, NOC and experience letters",
  "Documents with e-signatures and acknowledgements",
  "Hiring pipeline with resume match scores, reviews, goals (OKRs) and surveys",
  "Company feed: targeted announcements with read receipts and acknowledgements, polls, kudos, celebrations",
  "Approvals inbox with multi-step workflows and stand-in approvers",
  "HR assistant that answers from company policies and your own records, with sources",
  "Real-time updates across open tabs, installable as a phone app, 5 languages including Arabic (right-to-left)",
  "Exports (CSV, payroll register, bank file, PF ECR), webhooks, Slack and Teams alerts, read-only REST API, calendar feed",
];

export const FAQ: { q: string; a: string }[] = [
  {
    q: "What is HR+?",
    a: SUMMARY,
  },
  {
    q: "How much does HR+ cost?",
    a: "HR+ is free while it is in preview. No card is needed to set up a company.",
  },
  {
    q: "Which countries does HR+ payroll support?",
    a: "Payroll rules are built in for India (PF, ESI, professional tax, TDS), the United States, the United Kingdom, the United Arab Emirates and Singapore. For other countries you add an office and set its components, deductions and tax yourself. Each office has its own currency, time zone, weekend, public holidays and leave types.",
  },
  {
    q: "Can I try HR+ without signing up?",
    a: "Yes. The live demo signs you in as someone at Northwind Labs, a fictional company with offices in five countries, as an admin, HR partner, recruiter, manager or employee. Demo data resets every night.",
  },
  {
    q: "Who can see an employee's salary in HR+?",
    a: "Only the employee, the managers above them (the admin can limit this to direct managers or turn it off), HR staff who have been given compensation access, and admins. People marked as confidential pay are visible to admins only. Pay is blurred until someone chooses to show it, views are logged, and pay amounts are never sent in push notifications or emails.",
  },
  {
    q: "Where is HR+ data stored and how is it protected?",
    a: "HR+ runs on Cloudflare. Each company has its own database. All traffic uses HTTPS, passwords are hashed, two-step sign-in is available, every request passes rate limits, and every change is recorded in an activity log. Admins can export all company data or delete the company.",
  },
  {
    q: "Does HR+ work on phones?",
    a: "Yes. HR+ has a phone layout with a bottom tab bar, can be installed as an app, sends push notifications and works with a weak connection, showing an offline page when there is none.",
  },
  {
    q: "Which languages does HR+ support?",
    a: "English, Hindi, Arabic (right-to-left), Spanish and French. Each person picks their own language.",
  },
];

export const CONTACT = { email: OPERATOR.email, site: OPERATOR.site, app: OPERATOR.appUrl, owner: OPERATOR.name, place: OPERATOR.place };
