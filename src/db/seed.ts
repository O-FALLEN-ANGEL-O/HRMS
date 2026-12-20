/**
 * Demo data for HR+. Everything is generated relative to `today`, so the demo
 * always looks current. All people and companies here are fictional.
 *
 * `buildSeedStatements(orgId, today)` returns plain SQL, run inside the demo
 * company's database (org-do.ts) on first use and by the nightly reset.
 */
import { computePayslip, daysInMonth } from "../lib/payroll/engine";
import { PAYROLL_PRESETS } from "../lib/payroll/presets";
import { DEFAULT_POLICIES, HOLIDAY_PRESETS, LEAVE_PRESETS, SHIFT_PRESETS } from "../lib/company-presets";
import { sha256HexSync } from "../lib/sha256";
import { addDays, dayOfWeek, isWeekend, prevMonth, quarterLabel, startOfWeek, workingDays, zonedIso } from "../lib/utils";

type Row = Record<string, string | number | boolean | null | undefined>;

/* Deterministic PRNG so the seed is stable for a given day. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEPARTMENTS = [
  { id: "dep_eng", name: "Engineering", hue: 222 },
  { id: "dep_prd", name: "Product & Design", hue: 280 },
  { id: "dep_ppl", name: "People", hue: 340 },
  { id: "dep_sal", name: "Sales", hue: 32 },
  { id: "dep_cs", name: "Customer Success", hue: 170 },
  { id: "dep_fin", name: "Finance & Operations", hue: 140 },
];

const OFFICES = {
  blr: { id: "off_blr", name: "Bengaluru HQ", city: "Bengaluru", country: "IN", timezone: "Asia/Kolkata", currency: "INR", hq: true, hue: 222 },
  bom: { id: "off_bom", name: "Mumbai", city: "Mumbai", country: "IN", timezone: "Asia/Kolkata", currency: "INR", hq: false, hue: 32 },
  ixe: { id: "off_ixe", name: "Mangaluru support centre", city: "Mangaluru", country: "IN", timezone: "Asia/Kolkata", currency: "INR", hq: false, hue: 170 },
  ccu: { id: "off_ccu", name: "Kolkata", city: "Kolkata", country: "IN", timezone: "Asia/Kolkata", currency: "INR", hq: false, hue: 140 },
  lon: { id: "off_lon", name: "London", city: "London", country: "GB", timezone: "Europe/London", currency: "GBP", hq: false, hue: 260 },
  dxb: { id: "off_dxb", name: "Dubai", city: "Dubai", country: "AE", timezone: "Asia/Dubai", currency: "AED", hq: false, hue: 18 },
  sin: { id: "off_sin", name: "Singapore", city: "Singapore", country: "SG", timezone: "Asia/Singapore", currency: "SGD", hq: false, hue: 350 },
  nyc: { id: "off_nyc", name: "New York", city: "New York", country: "US", timezone: "America/New_York", currency: "USD", hq: false, hue: 200 },
} as const;
type OfficeKey = keyof typeof OFFICES;

/** Exchange rates into rupees, used for company-wide totals. */
const FX = { USD: 88.5, GBP: 117.2, AED: 24.1, SGD: 68.4 };

type Person = {
  code: string;
  name: string;
  role: "admin" | "hr" | "manager" | "employee" | "recruiter";
  title: string;
  dept: string;
  mgr: string | null;
  /** Annual pay in the office's currency (CTC in India). */
  ctc: number;
  joinedDaysAgo: number;
  birthday: string; // MM-DD
  office?: OfficeKey;
  options?: Record<string, boolean | number>;
  type?: "full_time" | "contract" | "intern";
  status?: "active" | "onboarding" | "offboarding" | "exited";
  exitedDaysAgo?: number;
  skills: string;
};

export const DEMO_PEOPLE: Person[] = [
  {
    code: "E001",
    name: "Meera Iyer",
    role: "admin",
    title: "Head of Operations",
    dept: "dep_fin",
    mgr: null,
    ctc: 48_00_000,
    joinedDaysAgo: 2400,
    birthday: "03-12",
    skills: "Operations, Finance, Compliance",
  },
  {
    code: "E002",
    name: "Arjun Rao",
    role: "hr",
    title: "HR Business Partner",
    dept: "dep_ppl",
    mgr: "E001",
    ctc: 16_00_000,
    joinedDaysAgo: 1500,
    birthday: "07-22",
    skills: "Employee relations, Policy, Payroll",
  },
  {
    code: "E003",
    name: "Kavya Nair",
    role: "manager",
    title: "Engineering Manager",
    dept: "dep_eng",
    mgr: "E001",
    ctc: 38_00_000,
    joinedDaysAgo: 1900,
    birthday: "10-16",
    skills: "Team leadership, System design, Go",
  },
  {
    code: "E004",
    name: "Rohan Desai",
    role: "employee",
    title: "Frontend Engineer",
    dept: "dep_eng",
    mgr: "E003",
    ctc: 14_00_000,
    joinedDaysAgo: 610,
    birthday: "01-08",
    skills: "React, TypeScript, Accessibility",
  },
  {
    code: "E005",
    name: "Sana Qureshi",
    role: "recruiter",
    title: "Talent Partner",
    dept: "dep_ppl",
    mgr: "E002",
    ctc: 11_00_000,
    joinedDaysAgo: 720,
    birthday: "05-30",
    skills: "Sourcing, Interviewing, Employer brand",
  },
  {
    code: "E006",
    name: "Vikram Shetty",
    role: "employee",
    title: "Backend Engineer",
    dept: "dep_eng",
    mgr: "E003",
    ctc: 18_00_000,
    joinedDaysAgo: 980,
    birthday: "10-14",
    skills: "Go, PostgreSQL, Kafka",
  },
  {
    code: "E007",
    name: "Ananya Bhat",
    role: "employee",
    title: "QA Engineer",
    dept: "dep_eng",
    mgr: "E003",
    ctc: 9_00_000,
    joinedDaysAgo: 400,
    birthday: "12-02",
    skills: "Playwright, Test strategy",
  },
  {
    code: "E008",
    name: "Farhan Sheikh",
    role: "employee",
    title: "DevOps Engineer",
    dept: "dep_eng",
    mgr: "E003",
    ctc: 20_00_000,
    joinedDaysAgo: 1300,
    birthday: "04-19",
    skills: "Kubernetes, Terraform, AWS",
  },
  {
    code: "E009",
    name: "Divya Menon",
    role: "manager",
    title: "Product Manager",
    dept: "dep_prd",
    mgr: "E001",
    ctc: 30_00_000,
    joinedDaysAgo: 1100,
    birthday: "08-05",
    skills: "Discovery, Roadmapping, Analytics",
  },
  {
    code: "E010",
    name: "Karthik Pai",
    role: "employee",
    title: "Product Designer",
    dept: "dep_prd",
    mgr: "E009",
    ctc: 15_00_000,
    joinedDaysAgo: 860,
    birthday: "10-21",
    skills: "Figma, Design systems, Prototyping",
  },
  {
    code: "E011",
    name: "Ishita Kulkarni",
    role: "employee",
    title: "UX Researcher",
    dept: "dep_prd",
    mgr: "E009",
    ctc: 12_00_000,
    joinedDaysAgo: 520,
    birthday: "02-27",
    skills: "Interviews, Usability testing",
  },
  {
    code: "E012",
    name: "Nikhil Joshi",
    role: "manager",
    title: "Sales Lead",
    dept: "dep_sal",
    mgr: "E001",
    ctc: 28_00_000,
    joinedDaysAgo: 1600,
    birthday: "06-11",
    office: "bom",
    skills: "Enterprise sales, Negotiation",
  },
  {
    code: "E013",
    name: "Priya Hegde",
    role: "employee",
    title: "Account Executive",
    dept: "dep_sal",
    mgr: "E012",
    ctc: 10_00_000,
    joinedDaysAgo: 450,
    birthday: "09-09",
    office: "bom",
    skills: "Pipeline management, Demos",
  },
  {
    code: "E014",
    name: "Aditya Kamath",
    role: "employee",
    title: "Sales Development Rep",
    dept: "dep_sal",
    mgr: "E012",
    ctc: 6_00_000,
    joinedDaysAgo: 210,
    birthday: "11-23",
    office: "bom",
    skills: "Outbound, CRM hygiene",
  },
  {
    code: "E015",
    name: "Lakshmi Prasad",
    role: "manager",
    title: "Customer Success Lead",
    dept: "dep_cs",
    mgr: "E001",
    ctc: 22_00_000,
    joinedDaysAgo: 1400,
    birthday: "03-03",
    skills: "Onboarding, Renewals",
  },
  {
    code: "E016",
    name: "Rahul Gowda",
    role: "employee",
    title: "Support Associate",
    dept: "dep_cs",
    mgr: "E015",
    ctc: 2_60_000,
    joinedDaysAgo: 160,
    birthday: "10-29",
    office: "ixe",
    skills: "Ticketing, Kannada, Hindi",
  },
  {
    code: "E017",
    name: "Neha Pillai",
    role: "employee",
    title: "Implementation Specialist",
    dept: "dep_cs",
    mgr: "E015",
    ctc: 8_00_000,
    joinedDaysAgo: 690,
    birthday: "07-14",
    skills: "Integrations, SQL",
  },
  {
    code: "E018",
    name: "Siddharth Kini",
    role: "employee",
    title: "Finance Analyst",
    dept: "dep_fin",
    mgr: "E001",
    ctc: 10_00_000,
    joinedDaysAgo: 830,
    birthday: "01-25",
    skills: "FP&A, Excel, Tally",
  },
  {
    code: "E019",
    name: "Pooja Shenoy",
    role: "employee",
    title: "Payroll Specialist",
    dept: "dep_ppl",
    mgr: "E002",
    ctc: 8_00_000,
    joinedDaysAgo: 940,
    birthday: "05-06",
    skills: "Payroll, PF/ESI compliance",
  },
  {
    code: "E020",
    name: "Manoj Kumar",
    role: "employee",
    title: "Facilities Manager",
    dept: "dep_fin",
    mgr: "E001",
    ctc: 7_00_000,
    joinedDaysAgo: 1750,
    birthday: "12-18",
    skills: "Vendors, Workplace",
  },
  {
    code: "E021",
    name: "Tanvi Agarwal",
    role: "employee",
    title: "Data Analyst",
    dept: "dep_eng",
    mgr: "E003",
    ctc: 13_00_000,
    joinedDaysAgo: 300,
    birthday: "08-30",
    skills: "SQL, dbt, Metabase",
  },
  {
    code: "E022",
    name: "Harsh Vardhan",
    role: "employee",
    title: "Mobile Engineer",
    dept: "dep_eng",
    mgr: "E003",
    ctc: 16_00_000,
    joinedDaysAgo: 3,
    birthday: "02-14",
    status: "onboarding",
    skills: "Kotlin, Swift, React Native",
  },
  {
    code: "E023",
    name: "Zoya Khan",
    role: "employee",
    title: "Content Designer",
    dept: "dep_prd",
    mgr: "E009",
    ctc: 9_00_000,
    joinedDaysAgo: -4,
    birthday: "06-25",
    status: "onboarding",
    skills: "UX writing, Localization",
  },
  {
    code: "E024",
    name: "Gautam Reddy",
    role: "employee",
    title: "Account Executive",
    dept: "dep_sal",
    mgr: "E012",
    ctc: 9_50_000,
    joinedDaysAgo: 1020,
    birthday: "04-02",
    office: "bom",
    status: "offboarding",
    skills: "Mid-market sales",
  },
  {
    code: "E025",
    name: "Riya Sen",
    role: "employee",
    title: "Engineering Intern",
    dept: "dep_eng",
    mgr: "E003",
    ctc: 3_60_000,
    joinedDaysAgo: 75,
    birthday: "09-17",
    type: "intern",
    skills: "Python, React",
  },
  {
    code: "E026",
    name: "Abhishek Naik",
    role: "employee",
    title: "Customer Success Manager",
    dept: "dep_cs",
    mgr: "E015",
    ctc: 12_00_000,
    joinedDaysAgo: 560,
    birthday: "11-05",
    skills: "Account health, QBRs",
  },
  {
    code: "E027",
    name: "Shreya Bose",
    role: "employee",
    title: "Finance Associate",
    dept: "dep_fin",
    mgr: "E018",
    ctc: 6_50_000,
    joinedDaysAgo: 260,
    birthday: "10-15",
    office: "ccu",
    skills: "AP/AR, GST",
  },
  {
    code: "E029",
    name: "Ritesh Mallya",
    role: "employee",
    title: "Sales Development Rep",
    dept: "dep_sal",
    mgr: "E012",
    ctc: 5_50_000,
    joinedDaysAgo: 520,
    birthday: "08-19",
    office: "bom",
    status: "exited",
    exitedDaysAgo: 70,
    skills: "Outbound",
  },
  {
    code: "E028",
    name: "Varun Malhotra",
    role: "employee",
    title: "Sales Engineer",
    dept: "dep_sal",
    mgr: "E012",
    ctc: 17_00_000,
    joinedDaysAgo: 700,
    birthday: "03-28",
    office: "bom",
    skills: "Solutioning, APIs",
  },
  {
    code: "E030",
    name: "Oliver Bennett",
    role: "manager",
    title: "Sales Director, Europe",
    dept: "dep_sal",
    mgr: "E001",
    ctc: 95_000,
    joinedDaysAgo: 900,
    birthday: "02-03",
    office: "lon",
    skills: "Enterprise sales, Team building",
  },
  {
    code: "E031",
    name: "Amelia Clarke",
    role: "employee",
    title: "Account Executive",
    dept: "dep_sal",
    mgr: "E030",
    ctc: 48_000,
    joinedDaysAgo: 380,
    birthday: "12-09",
    office: "lon",
    skills: "Mid-market sales, Discovery",
  },
  {
    code: "E032",
    name: "Thomas Wright",
    role: "employee",
    title: "Solutions Engineer",
    dept: "dep_sal",
    mgr: "E030",
    ctc: 62_000,
    joinedDaysAgo: 640,
    birthday: "07-01",
    office: "lon",
    options: { pension: true },
    skills: "Integrations, Demos, SQL",
  },
  {
    code: "E033",
    name: "Omar Al-Mansoori",
    role: "manager",
    title: "Customer Success Lead, MENA",
    dept: "dep_cs",
    mgr: "E015",
    ctc: 360_000,
    joinedDaysAgo: 820,
    birthday: "04-27",
    office: "dxb",
    options: { national: true },
    skills: "Arabic, Key accounts, Renewals",
  },
  {
    code: "E034",
    name: "Layla Haddad",
    role: "employee",
    title: "Support Specialist",
    dept: "dep_cs",
    mgr: "E033",
    ctc: 156_000,
    joinedDaysAgo: 430,
    birthday: "09-03",
    office: "dxb",
    skills: "Arabic, English, French, Ticketing",
  },
  {
    code: "E035",
    name: "Rami Saleh",
    role: "employee",
    title: "Support Specialist",
    dept: "dep_cs",
    mgr: "E033",
    ctc: 144_000,
    joinedDaysAgo: 250,
    birthday: "01-17",
    office: "dxb",
    skills: "Arabic, English, Troubleshooting",
  },
  {
    code: "E036",
    name: "Wei Ling Tan",
    role: "employee",
    title: "Backend Engineer",
    dept: "dep_eng",
    mgr: "E003",
    ctc: 132_000,
    joinedDaysAgo: 560,
    birthday: "06-08",
    office: "sin",
    skills: "Go, Kubernetes, Mandarin",
  },
  {
    code: "E037",
    name: "Marcus Lim",
    role: "employee",
    title: "Support Specialist",
    dept: "dep_cs",
    mgr: "E033",
    ctc: 60_000,
    joinedDaysAgo: 300,
    birthday: "11-30",
    office: "sin",
    options: { cpf: true },
    skills: "Customer support, Malay, Mandarin",
  },
  {
    code: "E038",
    name: "Jordan Miller",
    role: "employee",
    title: "Account Executive, North America",
    dept: "dep_sal",
    mgr: "E030",
    ctc: 110_000,
    joinedDaysAgo: 470,
    birthday: "03-21",
    office: "nyc",
    options: { stateTax: true, retirement: true },
    skills: "SaaS sales, Negotiation",
  },
  {
    code: "E039",
    name: "Emily Carter",
    role: "employee",
    title: "Customer Success Manager",
    dept: "dep_cs",
    mgr: "E015",
    ctc: 92_000,
    joinedDaysAgo: 200,
    birthday: "08-12",
    office: "nyc",
    options: { stateTax: true },
    skills: "Onboarding, Account health",
  },
];

export const DEMO_LOGINS = {
  admin: "E001",
  hr: "E002",
  manager: "E003",
  employee: "E004",
  recruiter: "E005",
} as const;

const empId = (code: string) => `emp_${code.toLowerCase()}`;
const officeOf = (p: Person) => OFFICES[p.office ?? "blr"];

/** Karnataka-only holidays apply to the Bengaluru and Mangaluru offices. */
const KARNATAKA_ONLY = ["Kannada Rajyotsava", "Ugadi", "Makara Sankranti"];

const LEAVE_ID = (country: string, code: string) => `lt_${country.toLowerCase()}_${code.toLowerCase()}`;

function q(v: Row[keyof Row]): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "1" : "0";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  return `'${String(v).replace(/'/g, "''")}'`;
}

function insert(table: string, rows: Row[]): string[] {
  return rows.map((r) => {
    const cols = Object.keys(r);
    return `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((c) => q(r[c])).join(", ")});`;
  });
}

export const TABLES_IN_DELETE_ORDER = [
  "course_assignments",
  "courses",
  "time_entries",
  "timesheets",
  "projects",
  "letter_requests",
  "cycle_entries",
  "comp_cycles",
  "pay_changes",
  "salary_revisions",
  "loans",
  "payroll_adjustments",
  "push_subscriptions",
  "webhooks",
  "api_keys",
  "email_outbox",
  "profile_changes",
  "leave_credits",
  "assistant_log",
  "acknowledgements",
  "signature_requests",
  "document_chunks",
  "documents",
  "document_templates",
  "audit_log",
  "notifications",
  "policies",
  "survey_responses",
  "surveys",
  "kudos",
  "wishes",
  "post_media",
  "poll_votes",
  "poll_options",
  "post_comments",
  "post_reactions",
  "post_recipients",
  "announcements",
  "ticket_comments",
  "tickets",
  "reviews",
  "key_results",
  "objectives",
  "lifecycle_tasks",
  "candidates",
  "jobs",
  "assets",
  "payslips",
  "payroll_runs",
  "payroll_rules",
  "salary_structures",
  "pay_bands",
  "expenses",
  "shift_swaps",
  "roster_entries",
  "shifts",
  "regularizations",
  "attendance",
  "holidays",
  "leave_requests",
  "leave_types",
  "sessions",
  "employees",
  "departments",
  "offices",
  "org_settings",
];

const POLICIES = [
  {
    title: "Leave policy",
    body: "Leave follows your country. India: 12 days casual, 10 days sick and 18 days earned leave. UK: 25 days annual leave plus bank holidays. UAE: 22 working days annual leave and 15 days fully paid sick leave. Singapore: 14 days annual, 14 days medical and 6 days childcare leave. US: 15 days PTO and 5 sick days. Leave is credited on 1 January. Apply at least 3 working days ahead for planned leave; sick leave can be applied on the day. Your manager approves leave; HR can approve if your manager is away. Unpaid leave is deducted from salary for each day taken.",
  },
  {
    title: "Work from home and hybrid",
    body: "Teams work hybrid: at least 2 office days a week, agreed with your manager. Mark attendance as Remote when working from home. Support teams follow the published shift roster instead. Internet reimbursement of up to ₹1,000 (or £25, AED 100, S$40, $30) a month is available for hybrid staff via Expenses.",
  },
  {
    title: "Expenses and reimbursements",
    body: "Submit expenses within 30 days of spending, in the currency you paid. Categories: travel, meals while travelling or with customers, internet, equipment (pre-approved by your manager), learning (up to ₹25,000 or local equivalent a year). Your manager approves; Finance reimburses approved claims with the next payroll run in your local currency.",
  },
  {
    title: "Payroll calendar",
    body: "Salaries are paid in local currency on the last working day of each month. Payroll locks on the 25th: leave, attendance corrections and expenses approved after that are processed next month. Payslips appear under Payroll once your country's run is finalized. India: PF 12% of basic up to ₹15,000, ESI when gross is ₹21,000 or less, Karnataka professional tax, TDS under the new regime. UK: PAYE, National Insurance and workplace pension. Singapore: CPF for citizens and PRs. UAE: no income tax; GPSSA pension for UAE nationals. US: federal and state withholding, Social Security and Medicare.",
  },
  {
    title: "Attendance, shifts and overtime",
    body: "Clock in and out from HR+ each working day. Core hours are 11:00 to 16:00 local time. Support staff work the published roster: Morning 06:00–14:00, General 09:00–18:00, Evening 14:00–22:00. Swap a shift with a colleague from Shifts; your manager approves. Time worked beyond your shift is overtime and should be agreed in advance. If you forget to clock in or out, raise a correction within 7 days.",
  },
  {
    title: "Health insurance and benefits",
    body: "India: group health insurance covers you, your spouse, up to two children and parents for ₹5,00,000 a year. UK: private medical insurance and a 3% employer pension. UAE: comprehensive medical insurance as required by law. Singapore: outpatient and hospitalisation cover. US: medical, dental and vision plans with 401(k). Everyone gets a learning budget and a wellness day off each quarter.",
  },
  {
    title: "Notice period and exits",
    body: "The notice period is 60 days in India (15 during probation), one month in the UK, UAE and Singapore, and two weeks in the US. Unused leave is paid out where local law requires it. Final settlement is paid within 45 days of the last working day. Return company assets before your last day.",
  },
];

const CODE_OF_CONDUCT = `Northwind Labs code of conduct

1. Respect. Treat colleagues, customers and partners with courtesy in every country we work in. Harassment, bullying and discrimination of any kind are not tolerated.

2. Honesty. Record time, expenses and results accurately. Never misrepresent our products or your work.

3. Confidentiality. Protect customer data and company information. Share it only with people who need it for their work, using approved tools.

4. Conflicts of interest. Tell your manager or the People team about outside work, investments or relationships that could affect your decisions here.

5. Gifts. Don't give or accept gifts worth more than a modest meal. Never offer anything to influence a decision.

6. Safety. Follow workplace safety rules at offices, customer sites and while travelling.

7. Speaking up. Report concerns to your manager, the People team or the anonymous helpline. We never retaliate against anyone who raises a concern in good faith.

By acknowledging this document you confirm you have read it and will follow it.`;

const HANDBOOK = `Northwind Labs employee handbook (2026 edition)

Welcome! This handbook explains how we work across our offices in Bengaluru, Mumbai, Mangaluru, Kolkata, London, Dubai, Singapore and New York.

Working hours. Most teams work hybrid with core hours of 11:00 to 16:00 local time. Support teams work published shifts; see Shifts in HR+.

Time off. Entitlements follow the law and custom in your country and are shown under Time off. Public holidays follow your office's calendar.

Pay. Salaries are paid monthly in your local currency on the last working day. Payslips appear in HR+ once payroll is finalized.

Equipment. You'll receive a laptop and anything else your role needs. Return it when you leave.

Help. Raise a ticket in the Helpdesk or ask the HR assistant.`;

const OFFER_TEMPLATE = `Offer of employment

Dear {{employee.name}},

We are delighted to offer you the position of {{employee.title}} at {{company.name}}, based at our {{office.name}} office, starting on {{employee.joinedOn}}.

Your annual salary will be {{salary.annual}}, paid monthly in {{salary.currency}}, and reviewed every year. You will report to {{manager.name}}.

This offer is subject to satisfactory references and proof of your right to work in {{office.country}}. Please sign below to accept.

{{company.name}}`;

const NDA_TEMPLATE = `Confidentiality agreement

This agreement is between {{company.name}} and {{employee.name}} ({{employee.title}}).

1. You will keep confidential all non-public information about the company, its customers and its people that you learn through your work.
2. You will use it only to do your job and return or delete it when you leave.
3. These obligations continue for three years after your employment ends.

Signed electronically on {{today}}.`;

const REMOTE_TEMPLATE = `Remote and hybrid work agreement

{{employee.name}} may work remotely up to {{custom.days}} days a week, agreed with {{manager.name}}.

You'll keep a safe and private workspace, protect company equipment and data, and stay reachable during core hours in {{office.timezone}}.`;

export function buildSeedStatements(orgId: string, today: string, opts: { includeDeletes?: boolean; now?: Date } = {}): string[] {
  const nowIso = (opts.now ?? new Date()).toISOString();
  const r = rng(Number(today.replace(/-/g, "")));
  const pick = <T>(arr: readonly T[]) => arr[Math.floor(r() * arr.length)]!;
  const out: string[] = [];
  if (opts.includeDeletes) out.push(...TABLES_IN_DELETE_ORDER.map((t) => `DELETE FROM ${t};`));

  /** An instant at a local time in a person's office. */
  const at = (date: string, hour: number, minute: number, tz = "Asia/Kolkata") =>
    zonedIso(date, `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`, tz);
  const created = (daysAgo: number, h = 10) => at(addDays(today, -daysAgo), h, Math.floor(r() * 60));

  /* Company */
  out.push(
    ...insert("org_settings", [
      {
        id: "org",
        org_id: orgId,
        name: "Northwind Labs",
        industry: "technology",
        size: "51-200",
        country: "IN",
        currency: "INR",
        timezone: "Asia/Kolkata",
        locale: "en-IN",
        language: "en",
        week_start: 1,
        fx_rates: JSON.stringify(FX),
        setup_step: 99,
        setup_done: true,
        features: JSON.stringify({ shifts: true, documents: true }),
        is_demo: true,
        created_at: created(2400),
      },
    ]),
  );
  out.push(
    ...insert(
      "offices",
      Object.values(OFFICES).map((o) => ({
        id: o.id,
        name: o.name,
        city: o.city,
        country: o.country,
        timezone: o.timezone,
        currency: o.currency,
        weekend: "0,6",
        is_hq: o.hq,
        hue: o.hue,
        created_at: created(2400),
      })),
    ),
  );
  out.push(...insert("departments", DEPARTMENTS));
  out.push(
    ...insert(
      "payroll_rules",
      Object.values(PAYROLL_PRESETS).map((rules) => ({ country: rules.country, rules: JSON.stringify(rules), updated_by: null, updated_at: created(300) })),
    ),
  );

  const people = DEMO_PEOPLE.map((p, i) => {
    const joinedOn = addDays(today, -p.joinedDaysAgo);
    const [first, last] = p.name
      .toLowerCase()
      .replace(/[^a-z ]/g, "")
      .split(" ");
    const o = officeOf(p);
    const dial = { IN: "+91 98", GB: "+44 7700 9", AE: "+971 50 ", SG: "+65 9", US: "+1 212 555 " }[o.country];
    return {
      id: empId(p.code),
      code: p.code,
      name: p.name,
      email: `${first}${o.country === "IN" ? "" : `.${last}`}@northwind-labs.example`,
      phone: `${dial}${String(4500_0000 + i * 137_911).slice(0, o.country === "IN" ? 8 : 4)}`,
      role: p.role,
      comp_access: p.role === "hr" ? 1 : 0,
      // The head of operations is the demo's confidential pay example.
      pay_confidential: p.code === "E001" ? 1 : 0,
      title: p.title,
      department_id: p.dept,
      manager_id: p.mgr ? empId(p.mgr) : null,
      office_id: o.id,
      location: o.city,
      employment_type: p.type ?? "full_time",
      status: p.status ?? "active",
      joined_on: joinedOn,
      exit_on: p.status === "offboarding" ? addDays(today, 10) : p.exitedDaysAgo ? addDays(today, -p.exitedDaysAgo) : null,
      birthday: `1995-${p.birthday}`,
      bio: null,
      skills: p.skills,
      hue: (i * 47 + 190) % 360,
      created_at: created(Math.max(p.joinedDaysAgo, 0) + 20),
    };
  });
  out.push(...insert("employees", people));

  /* Leave types per country */
  const countries = [...new Set(Object.values(OFFICES).map((o) => o.country))];
  out.push(
    ...insert(
      "leave_types",
      countries.flatMap((c) =>
        (LEAVE_PRESETS[c] ?? []).map((t) => ({
          id: LEAVE_ID(c, t.code),
          name: t.name,
          code: t.code,
          annual_quota: t.annualQuota,
          paid: t.paid,
          country: c,
          hue: t.hue,
        })),
      ),
    ),
  );

  /* Holidays per country; Karnataka festivals only for the Karnataka offices */
  const holidayRows: Row[] = [];
  for (const c of countries) {
    (HOLIDAY_PRESETS[c] ?? []).forEach(([date, name, optional], i) => {
      if (c === "IN" && KARNATAKA_ONLY.includes(name)) {
        for (const o of [OFFICES.blr, OFFICES.ixe])
          holidayRows.push({ id: `hol_${c}_${i}_${o.id}`, date, name, optional: !!optional, country: c, office_id: o.id });
      } else holidayRows.push({ id: `hol_${c}_${i}`, date, name, optional: !!optional, country: c, office_id: null });
    });
  }
  out.push(...insert("holidays", holidayRows));
  const holidaysFor = (p: Person) => {
    const o = officeOf(p);
    return holidayRows.filter((h) => !h.optional && h.country === o.country && (!h.office_id || h.office_id === o.id)).map((h) => String(h.date));
  };

  /* Leave requests */
  type LR = { emp: string; type: string; start: number; len: number; status: "pending" | "approved" | "rejected"; reason: string; createdDaysAgo: number };
  const lrs: LR[] = [
    { emp: "E004", type: "EL", start: 9, len: 3, status: "pending", reason: "Family function in Udupi", createdDaysAgo: 1 },
    { emp: "E004", type: "SL", start: -21, len: 1, status: "approved", reason: "Fever", createdDaysAgo: 21 },
    { emp: "E006", type: "CL", start: 3, len: 2, status: "pending", reason: "Moving to a new flat", createdDaysAgo: 2 },
    { emp: "E007", type: "EL", start: 14, len: 5, status: "pending", reason: "Trip to Coorg with family", createdDaysAgo: 0 },
    { emp: "E008", type: "CL", start: 0, len: 1, status: "approved", reason: "Personal errand", createdDaysAgo: 6 },
    { emp: "E010", type: "EL", start: -1, len: 4, status: "approved", reason: "Wedding in Kochi", createdDaysAgo: 18 },
    { emp: "E013", type: "SL", start: 0, len: 2, status: "approved", reason: "Viral fever", createdDaysAgo: 0 },
    { emp: "E017", type: "CL", start: 6, len: 1, status: "pending", reason: "Bank work", createdDaysAgo: 1 },
    { emp: "E021", type: "EL", start: 20, len: 3, status: "pending", reason: "Family visit in Jaipur", createdDaysAgo: 3 },
    { emp: "E014", type: "LOP", start: -12, len: 2, status: "approved", reason: "Exam leave", createdDaysAgo: 25 },
    { emp: "E026", type: "CL", start: -8, len: 1, status: "rejected", reason: "Personal", createdDaysAgo: 12 },
    { emp: "E011", type: "EL", start: -40, len: 5, status: "approved", reason: "Vacation", createdDaysAgo: 60 },
    { emp: "E006", type: "SL", start: -33, len: 2, status: "approved", reason: "Dental surgery", createdDaysAgo: 34 },
    { emp: "E031", type: "AL", start: 11, len: 5, status: "pending", reason: "Christmas with family in Edinburgh", createdDaysAgo: 2 },
    { emp: "E034", type: "AL", start: 16, len: 3, status: "pending", reason: "Visiting family in Beirut", createdDaysAgo: 1 },
    { emp: "E038", type: "PTO", start: -15, len: 2, status: "approved", reason: "Long weekend", createdDaysAgo: 30 },
    { emp: "E036", type: "MC", start: -5, len: 1, status: "approved", reason: "Flu", createdDaysAgo: 5 },
  ];
  const personBy = new Map(DEMO_PEOPLE.map((p) => [p.code, p]));
  const leaveRows = lrs.map((l, i) => {
    const p = personBy.get(l.emp)!;
    const hol = holidaysFor(p);
    let start = addDays(today, l.start);
    while (isWeekend(start) || hol.includes(start)) start = addDays(start, 1);
    let end = start;
    let added = 1;
    while (added < l.len) {
      end = addDays(end, 1);
      if (!isWeekend(end) && !hol.includes(end)) added++;
    }
    return {
      id: `lr_${i}`,
      employee_id: empId(l.emp),
      leave_type_id: LEAVE_ID(officeOf(p).country, l.type),
      start_date: start,
      end_date: end,
      days: workingDays(start, end, hol),
      half_day: false,
      reason: l.reason,
      status: l.status,
      approver_id: l.status === "pending" ? null : empId(p.mgr!),
      decision_note: l.status === "rejected" ? "Quarter-end renewals that day — can we move it to next week?" : null,
      decided_at: l.status === "pending" ? null : created(Math.max(l.createdDaysAgo - 1, 0), 15),
      created_at: created(l.createdDaysAgo),
    };
  });
  out.push(...insert("leave_requests", leaveRows));

  const onLeave = (code: string, date: string) =>
    leaveRows.some((l) => l.employee_id === empId(code) && l.status === "approved" && l.start_date <= date && l.end_date >= date);

  /* Shifts and rosters for the support team */
  const SHIFT_WORKERS = ["E016", "E017", "E026", "E034", "E035", "E037"];
  const shiftRows = SHIFT_PRESETS.map((s, i) => ({
    id: `sh_${s.code.toLowerCase()}`,
    name: s.name,
    code: s.code,
    start: s.start,
    end: s.end,
    break_minutes: s.breakMinutes,
    office_id: null,
    hue: s.hue,
    archived: false,
    _i: i,
  }));
  out.push(
    ...insert(
      "shifts",
      shiftRows.map(({ _i, ...s }) => s),
    ),
  );
  const shiftById = new Map(shiftRows.map((s) => [s.id, s]));
  const weekStart = startOfWeek(today, 1);
  const rosterRows: Row[] = [];
  const rota = ["sh_m", "sh_m", "sh_e", "sh_e", "sh_g", null, null]; // rotating pattern, two days off
  const shiftFor = (code: string, date: string): string | null => {
    const idx = SHIFT_WORKERS.indexOf(code);
    const day = (dayOfWeek(date) + 6) % 7; // Monday = 0
    const week = Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${weekStart}T00:00:00Z`)) / (7 * 86_400_000));
    return rota[(day + idx * 2 + week * 3 + 70) % 7] ?? null;
  };
  for (let d = addDays(weekStart, -7); d < addDays(weekStart, 14); d = addDays(d, 1)) {
    for (const code of SHIFT_WORKERS) {
      if (onLeave(code, d)) continue;
      rosterRows.push({
        id: `ro_${code}_${d}`,
        employee_id: empId(code),
        date: d,
        shift_id: shiftFor(code, d),
        published: d < addDays(weekStart, 7),
        note: null,
        updated_by: empId("E015"),
        updated_at: created(Math.max(0, -Math.floor((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)) + 3),
      });
    }
  }
  out.push(...insert("roster_entries", rosterRows));
  const nextSwapDay = (() => {
    let d = addDays(today, 2);
    while (!shiftFor("E034", d) || !shiftFor("E035", d) || shiftFor("E034", d) === shiftFor("E035", d)) d = addDays(d, 1);
    return d;
  })();
  out.push(
    ...insert("shift_swaps", [
      {
        id: "sw_0",
        requester_id: empId("E034"),
        date: nextSwapDay,
        with_id: empId("E035"),
        reason: "Doctor's appointment in the morning",
        colleague_accepted: true,
        status: "pending",
        approver_id: null,
        decided_at: null,
        created_at: created(1),
      },
    ]),
  );

  /* Attendance: last 30 days, at each person's local office time */
  const e004 = personBy.get("E004")!;
  let missedDay = addDays(today, -3);
  while (isWeekend(missedDay) || holidaysFor(e004).includes(missedDay)) missedDay = addDays(missedDay, -1);
  const attRows: Row[] = [];
  for (const p of DEMO_PEOPLE) {
    const joined = addDays(today, -p.joinedDaysAgo);
    const o = officeOf(p);
    const hol = holidaysFor(p);
    const shiftWorker = SHIFT_WORKERS.includes(p.code);
    for (let back = 30; back >= 0; back--) {
      const date = addDays(today, -back);
      const sid = shiftWorker ? shiftFor(p.code, date) : null;
      if (shiftWorker ? !sid : isWeekend(date) || hol.includes(date)) continue;
      if ((p.exitedDaysAgo && date > addDays(today, -p.exitedDaysAgo)) || date < joined || onLeave(p.code, date)) continue;
      const isToday = back === 0;
      if (isToday && (p.code === "E004" || r() < 0.3)) continue; // demo employee clocks in themselves
      if (p.code === "E004" && date === missedDay) continue; // a missed day, correction pending
      if (!isToday && p.code !== "E004" && r() < 0.05) continue; // the odd unexplained absence
      let inH = 9 + Math.floor(r() * 2);
      let inM = Math.floor(r() * 60);
      let outH = inH + 8 + Math.floor(r() * 2);
      let outM = Math.floor(r() * 60);
      if (sid) {
        const s = shiftById.get(sid)!;
        const [sh, sm] = s.start.split(":").map(Number) as [number, number];
        const late = Math.floor(r() * 14) - 4; // a few minutes either side
        inH = sh + Math.floor((sm + late) / 60);
        inM = (((sm + late) % 60) + 60) % 60;
        if (late < 0) inH = sh - 1;
        const [eh, em] = s.end.split(":").map(Number) as [number, number];
        const extra = r() < 0.25 ? 45 + Math.floor(r() * 60) : Math.floor(r() * 10); // occasional overtime
        outH = eh + Math.floor((em + extra) / 60);
        outM = (em + extra) % 60;
      }
      const checkIn = at(date, inH, inM, o.timezone);
      if (isToday && checkIn > nowIso) continue; // not clocked in yet
      const remote = !shiftWorker && r() < 0.3;
      const missingOut = !isToday && p.code === "E004" && back === 6;
      const checkOut = at(date, outH, outM, o.timezone);
      attRows.push({
        id: `att_${p.code}_${back}`,
        employee_id: empId(p.code),
        date,
        check_in: checkIn,
        check_out: isToday || missingOut || checkOut > nowIso ? null : checkOut,
        mode: remote ? "remote" : "office",
        lat: null,
        lng: null,
        note: null,
      });
    }
  }
  out.push(...insert("attendance", attRows));

  out.push(
    ...insert("regularizations", [
      {
        id: "reg_0",
        employee_id: empId("E004"),
        date: missedDay,
        check_in: at(missedDay, 9, 40),
        check_out: at(missedDay, 18, 30),
        reason: "Was at a client workshop in Whitefield all day and forgot to clock in.",
        status: "pending",
        approver_id: null,
        decided_at: null,
        created_at: created(2),
      },
      {
        id: "reg_1",
        employee_id: empId("E021"),
        date: addDays(today, -9),
        check_in: at(addDays(today, -9), 10, 0),
        check_out: at(addDays(today, -9), 19, 0),
        reason: "App was down when I tried to clock in.",
        status: "approved",
        approver_id: empId("E003"),
        decided_at: created(8),
        created_at: created(9),
      },
    ]),
  );

  /* Expenses, in the currency spent */
  const exp = [
    { emp: "E004", cat: "internet", amt: 999, d: 5, desc: "Home broadband — this month", status: "pending" },
    { emp: "E004", cat: "learning", amt: 4_200, d: 18, desc: "Frontend Masters annual plan", status: "approved" },
    { emp: "E006", cat: "travel", amt: 2_340, d: 4, desc: "Cab to and from the client office in Hebbal", status: "pending" },
    { emp: "E008", cat: "equipment", amt: 7_850, d: 9, desc: "Mechanical keyboard (pre-approved)", status: "pending" },
    { emp: "E013", cat: "meals", amt: 3_600, d: 7, desc: "Lunch with Kaveri Foods procurement team", status: "approved" },
    { emp: "E013", cat: "travel", amt: 11_480, d: 12, desc: "Flight Mumbai–Pune–Mumbai for renewal meeting", status: "reimbursed" },
    { emp: "E017", cat: "travel", amt: 1_250, d: 3, desc: "Auto and metro for on-site implementation", status: "pending" },
    { emp: "E021", cat: "learning", amt: 18_000, d: 15, desc: "dbt Coalesce virtual ticket", status: "rejected" },
    { emp: "E026", cat: "meals", amt: 2_100, d: 2, desc: "Customer QBR dinner", status: "pending" },
    { emp: "E010", cat: "internet", amt: 799, d: 20, desc: "Home broadband — last month", status: "reimbursed" },
    { emp: "E031", cat: "travel", amt: 186.4, d: 3, desc: "Train to Manchester for a customer workshop", status: "pending" },
    { emp: "E038", cat: "meals", amt: 142.75, d: 6, desc: "Dinner with Acme Health procurement", status: "approved" },
    { emp: "E033", cat: "travel", amt: 1_250, d: 4, desc: "Taxi to Abu Dhabi for a renewal meeting", status: "pending" },
  ] as const;
  out.push(
    ...insert(
      "expenses",
      exp.map((e, i) => {
        const p = personBy.get(e.emp)!;
        return {
          id: `exp_${i}`,
          employee_id: empId(e.emp),
          category: e.cat,
          amount: e.amt,
          currency: officeOf(p).currency,
          spent_on: addDays(today, -e.d),
          description: e.desc,
          status: e.status,
          approver_id: e.status === "pending" ? null : empId(p.mgr!),
          decided_at: e.status === "pending" ? null : created(e.d - 1),
          created_at: created(e.d),
        };
      }),
    ),
  );

  /* Salary structures and past payroll, per country */
  out.push(
    ...insert(
      "salary_structures",
      DEMO_PEOPLE.map((p) => ({
        employee_id: empId(p.code),
        annual_pay: p.ctc,
        currency: officeOf(p).currency,
        options: JSON.stringify(p.options ?? {}),
        effective_from: addDays(today, -Math.min(p.joinedDaysAgo, 200)),
      })),
    ),
  );
  const thisMonth = today.slice(0, 7);
  const runs = [prevMonth(prevMonth(thisMonth)), prevMonth(thisMonth)];
  runs.forEach((month, ri) => {
    const finalizedOn = `${month}-${String(daysInMonth(month) - 1).padStart(2, "0")}`;
    for (const c of countries) {
      const rules = PAYROLL_PRESETS[c]!;
      const runId = `run_${month}_${c.toLowerCase()}`;
      out.push(
        ...insert("payroll_runs", [
          {
            id: runId,
            month,
            country: c,
            currency: rules.currency,
            status: "finalized",
            created_by: empId("E002"),
            finalized_at: at(finalizedOn, 17, 10),
            ai_review: null,
            created_at: at(`${month}-25`, 11, 0),
          },
        ]),
      );
      out.push(
        ...insert(
          "payslips",
          DEMO_PEOPLE.filter(
            (p) =>
              officeOf(p).country === c &&
              addDays(today, -p.joinedDaysAgo) <= `${month}-01` &&
              (!p.exitedDaysAgo || addDays(today, -p.exitedDaysAgo) >= `${month}-01`),
          ).map((p) => {
            const unpaid = p.code === "E014" && ri === 1 ? 2 : 0;
            const slip = computePayslip(rules, {
              annualPay: p.ctc,
              daysInPeriod: daysInMonth(month),
              unpaidDays: unpaid,
              reimbursements: p.code === "E013" && ri === 1 ? 11_480 : p.code === "E010" && ri === 1 ? 799 : 0,
              options: p.options,
            });
            return {
              id: `ps_${month}_${p.code}`,
              run_id: runId,
              employee_id: empId(p.code),
              currency: rules.currency,
              days_in_period: slip.daysInPeriod,
              days_payable: slip.daysPayable,
              earnings: JSON.stringify(slip.earnings),
              deductions: JSON.stringify(slip.deductions),
              employer: JSON.stringify(slip.employer),
              reimbursements: slip.reimbursements,
              gross: slip.gross,
              total_deductions: slip.totalDeductions,
              net: slip.net,
              employer_cost: slip.employerCost,
            };
          }),
        ),
      );
    }
  });

  /* Assets */
  const assetRows: Row[] = [];
  let tagN = 1001;
  for (const p of DEMO_PEOPLE.filter((p) => p.joinedDaysAgo > 0 && p.status !== "exited")) {
    const mac = p.dept === "dep_eng" || p.dept === "dep_prd";
    const o = officeOf(p);
    const cost = { INR: mac ? 2_09_900 : 1_24_000, GBP: mac ? 2_199 : 1_349, AED: mac ? 8_999 : 5_499, SGD: mac ? 3_299 : 2_099, USD: mac ? 2_399 : 1_499 }[
      o.currency
    ]!;
    assetRows.push({
      id: `ast_${tagN}`,
      tag: `NW-${tagN}`,
      name: mac ? 'MacBook Pro 14" M4' : "ThinkPad T14 Gen 5",
      category: "laptop",
      serial: `SN${(tagN * 7919).toString(36).toUpperCase()}`,
      status: "assigned",
      assigned_to: empId(p.code),
      assigned_on: addDays(today, -Math.min(p.joinedDaysAgo, 900)),
      office_id: o.id,
      cost,
      currency: o.currency,
    });
    tagN++;
  }
  const spare: [string, "laptop" | "monitor" | "phone" | "accessory" | "furniture", string, number][] = [
    ['MacBook Pro 14" M4', "laptop", "available", 2_09_900],
    ["ThinkPad T14 Gen 5", "laptop", "repair", 1_24_000],
    ['Dell U2724D 27" monitor', "monitor", "available", 38_500],
    ['Dell U2724D 27" monitor', "monitor", "assigned", 38_500],
    ["iPhone 16 (test device)", "phone", "assigned", 79_900],
    ["Pixel 9 (test device)", "phone", "available", 74_999],
    ["Logitech MX Keys combo", "accessory", "available", 13_995],
    ["Herman Miller Sayl chair", "furniture", "assigned", 62_000],
  ];
  for (const [name, category, status, cost] of spare) {
    assetRows.push({
      id: `ast_${tagN}`,
      tag: `NW-${tagN}`,
      name,
      category,
      serial: `SN${(tagN * 7919).toString(36).toUpperCase()}`,
      status,
      assigned_to: status === "assigned" ? empId(pick(["E004", "E022", "E010", "E008"])) : null,
      assigned_on: status === "assigned" ? addDays(today, -60) : null,
      office_id: OFFICES.blr.id,
      cost,
      currency: "INR",
    });
    tagN++;
  }
  out.push(...insert("assets", assetRows));

  /* Recruiting */
  const jobsData = [
    {
      id: "job_be",
      title: "Senior Backend Engineer",
      dept: "dep_eng",
      loc: "Bengaluru",
      mode: "hybrid",
      mgr: "E003",
      openings: 2,
      desc: "Own core services for payroll and attendance processing. You'll design APIs used by thousands of employees daily, mentor two engineers, and improve reliability.",
      req: "5+ years building backend services in Go, Java or TypeScript\nStrong PostgreSQL and data modelling\nExperience with queues (Kafka, SQS) and distributed systems\nComfortable owning on-call for your services\nNice to have: payroll or fintech domain experience",
    },
    {
      id: "job_pd",
      title: "Product Designer",
      dept: "dep_prd",
      loc: "Bengaluru",
      mode: "hybrid",
      mgr: "E009",
      openings: 1,
      desc: "Design the employee self-service experience end to end, from research through shipped UI, working closely with engineering.",
      req: "3+ years of product design for web or mobile apps\nA portfolio showing shipped work and your process\nDesign systems experience in Figma\nComfort running usability tests\nNice to have: B2B SaaS or HR tech",
    },
    {
      id: "job_csm",
      title: "Customer Success Manager",
      dept: "dep_cs",
      loc: "Mangaluru",
      mode: "onsite",
      mgr: "E015",
      openings: 1,
      desc: "Own a book of 40 mid-market customers: onboarding, adoption, renewals and expansion.",
      req: "3+ years in customer success or account management for SaaS\nTrack record on renewals and NRR\nExcellent written and spoken English; Kannada a plus\nComfort with data and dashboards",
    },
    {
      id: "job_ae",
      title: "Account Executive, Mid-market",
      dept: "dep_sal",
      loc: "Mumbai",
      mode: "hybrid",
      mgr: "E012",
      openings: 1,
      desc: "Run full-cycle sales for 200–1,000 employee companies across West India.",
      req: "2+ years closing B2B SaaS deals\nExperience running demos and negotiating with finance and HR buyers\nCRM discipline (HubSpot or Salesforce)\nHindi and English; Marathi a plus",
    },
    {
      id: "job_uk",
      title: "Account Executive, UK & Ireland",
      dept: "dep_sal",
      loc: "London",
      mode: "hybrid",
      mgr: "E030",
      openings: 1,
      desc: "Open new mid-market accounts across the UK and Ireland with Oliver's growing European team.",
      req: "3+ years closing B2B SaaS deals in the UK\nComfortable running demos for HR and finance leaders\nSalesforce and MEDDICC\nRight to work in the UK",
    },
  ];
  const jobOffice: Record<string, string> = { Bengaluru: OFFICES.blr.id, Mangaluru: OFFICES.ixe.id, Mumbai: OFFICES.bom.id, London: OFFICES.lon.id };
  out.push(
    ...insert(
      "jobs",
      jobsData.map((j, i) => ({
        id: j.id,
        title: j.title,
        department_id: j.dept,
        office_id: jobOffice[j.loc] ?? null,
        location: j.loc,
        work_mode: j.mode,
        description: j.desc,
        requirements: j.req,
        openings: j.openings,
        status: "open",
        hiring_manager_id: empId(j.mgr),
        created_at: created(40 - i * 6),
      })),
    ),
  );

  const cands: { job: string; name: string; stage: string; score: number | null; source: string; resume: string }[] = [
    {
      job: "job_be",
      name: "Aman Verma",
      stage: "interview",
      score: 86,
      source: "Referral",
      resume:
        "Backend engineer with 6 years at a Bengaluru fintech. Built the ledger and payout services in Go on PostgreSQL, moved settlement jobs to Kafka, cut p99 latency by 40%. Led on-call for payments. Mentored three engineers. B.Tech, NIT Surathkal.",
    },
    {
      job: "job_be",
      name: "Sneha Rajan",
      stage: "screening",
      score: 74,
      source: "LinkedIn",
      resume:
        "5 years Java/Spring Boot at an e-commerce company. Designed order and inventory APIs, MySQL and Redis, some Kafka. Interested in moving to Go. Mentors interns. B.E., PES University.",
    },
    {
      job: "job_be",
      name: "Mohit Sharma",
      stage: "applied",
      score: null,
      source: "Careers page",
      resume:
        "Full-stack developer, 3 years. Node.js, Express, MongoDB, React. Built internal admin tools and a reporting dashboard. Some AWS Lambda. Looking for a backend-focused role.",
    },
    {
      job: "job_be",
      name: "Fathima Rizwan",
      stage: "offer",
      score: 91,
      source: "Referral",
      resume:
        "Staff engineer, 8 years. TypeScript and Go services on PostgreSQL at a payroll SaaS company: salary computation engine, statutory reports for PF/ESI, multi-tenant data model. Ran incident reviews and owned SLOs. Speaker at GopherCon India.",
    },
    {
      job: "job_be",
      name: "Chetan Patil",
      stage: "rejected",
      score: 41,
      source: "Agency",
      resume: "4 years of PHP/Laravel for agency projects. MySQL, jQuery. Some Docker. Freelance WordPress work.",
    },
    {
      job: "job_pd",
      name: "Ira Mukherjee",
      stage: "interview",
      score: 82,
      source: "Dribbble",
      resume:
        "Product designer, 4 years at a B2B SaaS startup. Led the redesign of an expense app; set up the Figma design system and ran weekly usability tests. Portfolio includes shipped mobile and web flows.",
    },
    {
      job: "job_pd",
      name: "Kunal Sethi",
      stage: "screening",
      score: null,
      source: "Careers page",
      resume:
        "Visual designer with 5 years in branding and marketing sites. Strong illustration and motion. Some app UI for a fitness startup. Learning UX research.",
    },
    {
      job: "job_pd",
      name: "Ritika Das",
      stage: "applied",
      score: null,
      source: "LinkedIn",
      resume:
        "UX designer, 3 years. Designed onboarding and settings for a HR tech product used by 300 companies. Ran card sorts and interviews. Figma, FigJam, Maze. Built and maintained a component library with engineers.",
    },
    {
      job: "job_csm",
      name: "Deepak Shetty",
      stage: "interview",
      score: 79,
      source: "Referral",
      resume:
        "Customer success manager, 4 years, managing 35 SMB accounts for a SaaS billing product. Ran QBRs, improved renewal rate to 92%. Fluent in Kannada, Tulu, English, Hindi. Based in Mangaluru.",
    },
    {
      job: "job_csm",
      name: "Ayesha Banu",
      stage: "applied",
      score: null,
      source: "Naukri",
      resume: "Account manager at a telecom company for 6 years. Handled enterprise escalations and renewals. Excel and Salesforce. Relocating to Mangaluru.",
    },
    {
      job: "job_ae",
      name: "Rakesh Iyer",
      stage: "screening",
      score: 68,
      source: "LinkedIn",
      resume:
        "Inside sales, 3 years at a marketing SaaS. Ran demos for HR and marketing heads, closed ₹1.2 Cr ARR last year. HubSpot power user. Hindi, English, Marathi.",
    },
    {
      job: "job_ae",
      name: "Pallavi Joshi",
      stage: "hired",
      score: 88,
      source: "Referral",
      resume:
        "Account executive, 4 years selling HR and payroll software to mid-market companies in Mumbai and Pune. 130% of quota two years running. Salesforce, MEDDICC.",
    },
  ];
  out.push(
    ...insert(
      "candidates",
      cands.map((c, i) => ({
        id: `cand_${i}`,
        job_id: c.job,
        name: c.name,
        email: `${c.name.split(" ")[0]!.toLowerCase()}.${c.name.split(" ")[1]!.toLowerCase()}@mail.example`,
        phone: null,
        source: c.source,
        resume_text: c.resume,
        stage: c.stage,
        match_score: c.score,
        match_summary:
          c.score === null
            ? null
            : JSON.stringify({
                summary:
                  c.score >= 80
                    ? "Strong match on core requirements with directly relevant experience."
                    : c.score >= 60
                      ? "Partial match; some key requirements need probing in interviews."
                      : "Weak match for this role's core requirements.",
                strengths: c.resume
                  .split(/[.,]/)
                  .slice(0, 2)
                  .map((s) => s.trim())
                  .filter(Boolean),
                gaps: c.score >= 85 ? [] : ["Verify depth on the role's must-have skills"],
                questions: ["Walk me through a system or project you owned end to end.", "What would you change about it now?"],
                source: "rules",
              }),
        created_at: created(30 - i * 2),
      })),
    ),
  );

  /* Lifecycle */
  const onboarding = (code: string, joinOffset: number, doneCount: number) =>
    [
      ["Send welcome email and first-day plan", "hr", -5],
      ["Collect documents (PAN, Aadhaar, bank details)", "hr", -3],
      ["Prepare laptop and accounts", "admin", -1],
      ["Assign onboarding buddy", "manager", 0],
      ["Add to payroll and PF", "hr", 2],
      ["30-minute 1:1 with manager", "manager", 1],
      ["Set first-quarter goals", "manager", 14],
      ["Complete security and POSH training", "employee", 7],
    ].map(([title, owner, off], i) => ({
      id: `lt_${code}_${i}`,
      employee_id: empId(code),
      kind: "onboarding",
      title,
      owner_role: owner,
      due_on: addDays(today, joinOffset + (off as number)),
      done_at: i < doneCount ? created(1) : null,
      sort: i,
    }));
  const offboarding = (code: string) =>
    [
      ["Accept resignation and confirm last working day", "hr", -20],
      ["Knowledge transfer plan", "manager", -5],
      ["Revoke system access", "admin", 10],
      ["Collect laptop and ID card", "admin", 10],
      ["Exit interview", "hr", 8],
      ["Full and final settlement", "hr", 40],
    ].map(([title, owner, off], i) => ({
      id: `lt_${code}_x${i}`,
      employee_id: empId(code),
      kind: "offboarding",
      title,
      owner_role: owner,
      due_on: addDays(today, off as number),
      done_at: i < 1 ? created(19) : null,
      sort: i,
    }));
  out.push(...insert("lifecycle_tasks", [...onboarding("E022", -3, 5), ...onboarding("E023", 4, 1), ...offboarding("E024")]));

  /* OKRs */
  const quarter = quarterLabel(today);
  const okrs = [
    {
      id: "obj_1",
      owner: "E001",
      title: "Make HR+ the place every employee starts their day",
      krs: [
        ["Weekly active employees", 60, 90, 78, "%"],
        ["Leave requests approved within 24h", 55, 90, 81, "%"],
        ["eNPS", 12, 30, 24, "pts"],
      ],
    },
    {
      id: "obj_2",
      owner: "E003",
      title: "Ship a reliable payroll engine",
      krs: [
        ["Payroll runs with zero manual corrections", 0, 3, 2, "runs"],
        ["p95 payslip generation time", 12, 3, 4.5, "s"],
        ["Test coverage on salary rules", 40, 90, 72, "%"],
      ],
    },
    {
      id: "obj_3",
      owner: "E004",
      title: "Make self-service accessible to everyone",
      krs: [
        ["WCAG AA issues fixed", 0, 40, 31, "issues"],
        ["Screens with keyboard-only flows", 10, 32, 24, "screens"],
      ],
    },
    {
      id: "obj_4",
      owner: "E012",
      title: "Grow mid-market revenue in West India",
      krs: [
        ["New ARR closed", 0, 150, 92, "₹L"],
        ["Qualified pipeline created", 0, 600, 510, "₹L"],
      ],
    },
    {
      id: "obj_5",
      owner: "E015",
      title: "Keep customers longer",
      krs: [
        ["Gross revenue retention", 88, 94, 91, "%"],
        ["Onboarding finished within 30 days", 50, 85, 70, "%"],
      ],
    },
  ] as const;
  out.push(
    ...insert(
      "objectives",
      okrs.map((o) => ({ id: o.id, owner_id: empId(o.owner), title: o.title, quarter, created_at: created(30) })),
    ),
  );
  out.push(
    ...insert(
      "key_results",
      okrs.flatMap((o) =>
        o.krs.map(([title, start, target, current, unit], i) => ({ id: `${o.id}_kr${i}`, objective_id: o.id, title, start, target, current, unit })),
      ),
    ),
  );

  const half = Number(today.slice(5, 7)) <= 6 ? "H1" : "H2";
  const prevCycle = half === "H1" ? `H2 ${Number(today.slice(0, 4)) - 1}` : `H1 ${today.slice(0, 4)}`;
  const curCycle = `${half} ${today.slice(0, 4)}`;
  out.push(
    ...insert("reviews", [
      {
        id: "rev_0",
        employee_id: empId("E004"),
        reviewer_id: empId("E003"),
        cycle: prevCycle,
        rating: 4,
        strengths: "Led the accessibility audit and fixed most issues himself; great at explaining UI trade-offs.",
        growth: "Write design docs earlier so backend can plan.",
        summary:
          "Rohan exceeded expectations this cycle. He owned accessibility end to end and raised the bar for the frontend team. Next cycle he should take on technical design for a larger feature.",
        status: "submitted",
        created_at: created(110),
      },
      {
        id: "rev_1",
        employee_id: empId("E006"),
        reviewer_id: empId("E003"),
        cycle: prevCycle,
        rating: 3,
        strengths: "Dependable on-call; solid Go.",
        growth: "Share context more in code reviews.",
        summary: "Vikram met expectations, delivering the attendance service on time and keeping it stable.",
        status: "submitted",
        created_at: created(110),
      },
      {
        id: "rev_2",
        employee_id: empId("E004"),
        reviewer_id: empId("E003"),
        cycle: curCycle,
        rating: null,
        strengths: null,
        growth: null,
        summary: null,
        status: "draft",
        created_at: created(4),
      },
      {
        id: "rev_3",
        employee_id: empId("E007"),
        reviewer_id: empId("E003"),
        cycle: curCycle,
        rating: null,
        strengths: null,
        growth: null,
        summary: null,
        status: "draft",
        created_at: created(4),
      },
    ]),
  );

  /* Compensation: bands per country, ratings, a promotion waiting for approval and an open merit cycle */
  const BANDS: Record<string, [string, string, number, number, number][]> = {
    IN: [
      ["L1", "Associate", 2_40_000, 4_20_000, 6_00_000],
      ["L2", "Specialist", 5_50_000, 8_50_000, 11_50_000],
      ["L3", "Senior specialist", 10_00_000, 15_00_000, 20_00_000],
      ["L4", "Lead", 18_00_000, 26_00_000, 34_00_000],
      ["L5", "Head", 32_00_000, 45_00_000, 58_00_000],
    ],
    GB: [
      ["L3", "Senior specialist", 45_000, 60_000, 75_000],
      ["L4", "Lead", 60_000, 80_000, 100_000],
      ["L5", "Head", 85_000, 105_000, 125_000],
    ],
    AE: [
      ["L2", "Specialist", 120_000, 160_000, 200_000],
      ["L4", "Lead", 280_000, 360_000, 440_000],
    ],
    SG: [["L3", "Senior specialist", 48_000, 62_000, 76_000]],
    US: [
      ["L3", "Senior specialist", 70_000, 90_000, 110_000],
      ["L4", "Lead", 90_000, 115_000, 140_000],
    ],
  };
  const bandRows = Object.entries(BANDS).flatMap(([c, list]) =>
    list.map(([level, name, min, mid, max]) => ({
      id: `band_${c.toLowerCase()}_${level.toLowerCase()}`,
      name,
      level,
      country: c,
      currency: Object.values(OFFICES).find((o) => o.country === c)!.currency,
      min,
      mid,
      max,
      created_at: created(400),
    })),
  );
  out.push(...insert("pay_bands", bandRows));
  // Everyone sits in the band whose midpoint is closest to their pay.
  for (const p of DEMO_PEOPLE) {
    const c = officeOf(p).country;
    const best = bandRows.filter((b) => b.country === c).sort((a, b) => Math.abs(a.mid - p.ctc) - Math.abs(b.mid - p.ctc))[0];
    if (best && p.status !== "exited") out.push(`UPDATE employees SET band_id = '${best.id}' WHERE id = '${empId(p.code)}';`);
  }
  // Last cycle's ratings for India, so the merit review has something to work from.
  const rated = new Set(["E004", "E006"]);
  const inPeople = DEMO_PEOPLE.filter((p) => officeOf(p).country === "IN" && p.mgr && !p.status && !rated.has(p.code));
  out.push(
    ...insert(
      "reviews",
      inPeople.map((p, i) => ({
        id: `rev_c_${p.code.toLowerCase()}`,
        employee_id: empId(p.code),
        reviewer_id: empId(p.mgr!),
        cycle: prevCycle,
        rating: [3, 4, 3, 5, 2, 4, 3, 3, 4, 3][i % 10],
        strengths: null,
        growth: null,
        summary: "Calibrated rating for the last cycle.",
        status: "submitted",
        created_at: created(100),
      })),
    ),
  );
  out.push(
    ...insert("pay_changes", [
      {
        id: "pc_rohan",
        employee_id: empId("E004"),
        kind: "promotion",
        current_pay: 14_00_000,
        proposed_pay: 15_68_000,
        currency: "INR",
        pct: 12,
        effective_from: `${addDays(today, 20).slice(0, 7)}-01`,
        new_title: "Senior Frontend Engineer",
        new_band_id: "band_in_l3",
        reason: "Owns accessibility end to end and leads frontend design reviews; working at senior level for two cycles.",
        route: JSON.stringify(["skip", "people"]),
        status: "pending",
        proposed_by: empId("E003"),
        last_approver_id: null,
        trail: JSON.stringify([{ by: empId("E003"), step: "proposed", at: created(2) }]),
        decision_note: null,
        decided_at: null,
        cycle_id: null,
        letter_id: null,
        created_at: created(2),
      },
    ]),
  );
  out.push(
    ...insert("comp_cycles", [
      {
        id: "cyc_in",
        name: `Merit review ${Number(today.slice(0, 4)) + 1}`,
        country: "IN",
        currency: "INR",
        budget_pct: 8,
        effective_from: `${Number(today.slice(0, 4)) + 1}-04-01`,
        matrix: JSON.stringify([
          [0, 0, 0],
          [3, 2, 1],
          [7, 6, 4],
          [10, 8.5, 6],
          [14, 12, 9],
        ]),
        review_cycle: prevCycle,
        status: "open",
        created_by: empId("E002"),
        released_at: null,
        created_at: created(5),
      },
    ]),
  );

  /* Timesheets: projects, last week approved, this week in progress, one week waiting for Kavya */
  const monday = (d: string) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
  const thisWeek = monday(today);
  const lastWeek = addDays(thisWeek, -7);
  out.push(
    ...insert("projects", [
      {
        id: "prj_atlas",
        name: "Atlas mobile app",
        code: "ATLAS",
        client: "Harbor Bank",
        billable: 1,
        active: 1,
        owner_id: empId("E003"),
        hue: 210,
        created_at: created(200),
      },
      {
        id: "prj_nova",
        name: "Nova analytics",
        code: "NOVA",
        client: "Grove Retail",
        billable: 1,
        active: 1,
        owner_id: empId("E003"),
        hue: 150,
        created_at: created(150),
      },
      { id: "prj_int", name: "Internal tools", code: "INT", client: null, billable: 0, active: 1, owner_id: empId("E002"), hue: 30, created_at: created(300) },
      {
        id: "prj_mtg",
        name: "Meetings and admin",
        code: "ADMIN",
        client: null,
        billable: 0,
        active: 1,
        owner_id: empId("E002"),
        hue: 280,
        created_at: created(300),
      },
    ]),
  );
  const sheet = (id: string, code: string, week: string, status: string, plan: [string, number[]][]) => {
    out.push(
      ...insert("timesheets", [
        {
          id,
          employee_id: empId(code),
          week_start: week,
          status,
          submitted_at: status === "draft" ? null : created(2),
          decided_by: status === "approved" ? empId("E003") : null,
          decided_at: status === "approved" ? created(1) : null,
          note: null,
          created_at: created(9),
        },
      ]),
    );
    const rows = plan.flatMap(([prj, mins], pi) =>
      mins
        .map((m, di) => (m ? { id: `${id}_${pi}_${di}`, timesheet_id: id, project_id: prj, date: addDays(week, di), minutes: m, note: null } : null))
        .filter((x) => x !== null),
    );
    if (rows.length) out.push(...insert("time_entries", rows));
  };
  sheet("ts_rohan_last", "E004", lastWeek, "approved", [
    ["prj_atlas", [360, 390, 300, 420, 330, 0, 0]],
    ["prj_mtg", [90, 60, 120, 60, 90, 0, 0]],
  ]);
  sheet("ts_vikram_last", "E006", lastWeek, "submitted", [
    ["prj_nova", [420, 450, 400, 480, 300, 0, 0]],
    ["prj_int", [60, 30, 60, 0, 120, 0, 0]],
  ]);
  const elapsed = Math.min(5, (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7);
  sheet("ts_rohan_now", "E004", thisWeek, "draft", [["prj_atlas", [390, 420, 360, 400, 380, 0, 0].map((m, i) => (i < elapsed ? m : 0))]]);

  /* Letters */
  out.push(
    ...insert("letter_requests", [
      {
        id: "ltr_priya",
        employee_id: empId("E013"),
        kind: "salary",
        addressed_to: "The Manager, HDFC Bank",
        purpose: "Home loan application",
        status: "pending",
        document_id: null,
        decided_by: null,
        note: null,
        decided_at: null,
        created_at: created(1),
      },
      {
        id: "ltr_rohan",
        employee_id: empId("E004"),
        kind: "visa",
        addressed_to: "Consulate General of Japan",
        purpose: "Holiday in Japan, 12 to 26 April",
        status: "pending",
        document_id: null,
        decided_by: null,
        note: null,
        decided_at: null,
        created_at: created(0),
      },
    ]),
  );

  /* Learning */
  const courseRows = [
    {
      id: "crs_posh",
      title: "Prevention of sexual harassment (POSH)",
      description: "What harassment is, how to report it, and what happens next. Required by law every year for everyone in India.",
      url: "https://www.youtube.com/results?search_query=POSH+awareness+training",
      minutes: 40,
      mandatory: 1,
      audience: JSON.stringify({ all: true }),
      due_days: 30,
      auto_assign: 1,
      renew_months: 12,
      created_by: empId("E002"),
      archived: 0,
      created_at: created(60),
    },
    {
      id: "crs_sec",
      title: "Security awareness: phishing and passwords",
      description: "Spot phishing, use the password manager, report suspicious emails in one click.",
      url: "https://www.cisa.gov/secure-our-world",
      minutes: 25,
      mandatory: 1,
      audience: JSON.stringify({ all: true }),
      due_days: 21,
      auto_assign: 1,
      renew_months: 12,
      created_by: empId("E002"),
      archived: 0,
      created_at: created(40),
    },
    {
      id: "crs_a11y",
      title: "Accessibility basics for engineers",
      description: "WCAG in practice: keyboard, contrast, labels, screen readers.",
      url: "https://www.w3.org/WAI/fundamentals/accessibility-intro/",
      minutes: 60,
      mandatory: 0,
      audience: JSON.stringify({ departments: ["dep_eng"] }),
      due_days: 45,
      auto_assign: 1,
      renew_months: 0,
      created_by: empId("E002"),
      archived: 0,
      created_at: created(20),
    },
  ];
  out.push(...insert("courses", courseRows));
  const learners = DEMO_PEOPLE.filter((p) => !p.status);
  const assignments = courseRows.flatMap((c, ci) =>
    learners
      .filter((p) => c.id !== "crs_a11y" || p.dept === "dep_eng")
      .map((p, i) => {
        const roll = (i * 7 + ci * 3) % 10;
        const assignedAgo = c.id === "crs_posh" ? 50 : c.id === "crs_sec" ? 35 : 18;
        return {
          id: `ca_${c.id}_${p.code.toLowerCase()}`,
          course_id: c.id,
          employee_id: empId(p.code),
          assigned_at: created(assignedAgo),
          due_on: addDays(today, c.due_days - assignedAgo),
          started_at: roll < 8 ? created(assignedAgo - 2) : null,
          completed_at: roll < 6 && p.code !== "E004" ? created(assignedAgo - 5) : null,
          reflection: null,
        };
      }),
  );
  out.push(...insert("course_assignments", assignments));

  /* Helpdesk */
  const tix = [
    {
      req: "E004",
      subject: "VPN disconnects every 20 minutes",
      desc: "Since the macOS update the VPN drops every 20 minutes and I have to log in again.",
      cat: "IT",
      pri: "high",
      status: "in_progress",
      asg: "E008",
      d: 2,
    },
    {
      req: "E016",
      subject: "PF number not showing on payslip",
      desc: "My UAN and PF account number are missing from last month's payslip.",
      cat: "Payroll",
      pri: "medium",
      status: "open",
      asg: null,
      d: 1,
    },
    {
      req: "E013",
      subject: "Need Form 16 for last year",
      desc: "Applying for a home loan and the bank needs Form 16 for FY 2025-26.",
      cat: "Payroll",
      pri: "medium",
      status: "resolved",
      asg: "E019",
      d: 9,
    },
    {
      req: "E010",
      subject: "AC not working on 3rd floor meeting room",
      desc: "The AC in Kudremukh room has been off since morning.",
      cat: "Facilities",
      pri: "low",
      status: "open",
      asg: "E020",
      d: 0,
    },
    {
      req: "E021",
      subject: "How do I add my parents to health insurance?",
      desc: "My parents moved in with me. How can I add them to the group policy?",
      cat: "HR",
      pri: "low",
      status: "open",
      asg: null,
      d: 3,
    },
    {
      req: "E007",
      subject: "Request access to staging database",
      desc: "Need read-only access to staging Postgres to debug flaky tests.",
      cat: "IT",
      pri: "medium",
      status: "resolved",
      asg: "E008",
      d: 6,
    },
  ] as const;
  out.push(
    ...insert(
      "tickets",
      tix.map((t, i) => ({
        id: `tkt_${i}`,
        number: 1041 + i,
        requester_id: empId(t.req),
        subject: t.subject,
        description: t.desc,
        category: t.cat,
        priority: t.pri,
        status: t.status,
        assignee_id: t.asg ? empId(t.asg) : null,
        triaged_by: "rules",
        created_at: created(t.d, 9),
        updated_at: created(Math.max(t.d - 1, 0), 16),
      })),
    ),
  );
  out.push(
    ...insert("ticket_comments", [
      {
        id: "tc_0",
        ticket_id: "tkt_0",
        author_id: empId("E008"),
        body: "Looks like the new client profile. Can you try reinstalling from the Self Service app and tell me if it still drops?",
        created_at: created(1, 11),
      },
      { id: "tc_1", ticket_id: "tkt_0", author_id: empId("E004"), body: "Reinstalled — it lasted an hour, then dropped again.", created_at: created(1, 15) },
      {
        id: "tc_2",
        ticket_id: "tkt_2",
        author_id: empId("E019"),
        body: "Form 16 Part A and B are uploaded to your documents. Let me know if the bank needs anything else.",
        created_at: created(8, 12),
      },
      {
        id: "tc_3",
        ticket_id: "tkt_5",
        author_id: empId("E008"),
        body: "Granted read-only role `staging_ro`. Credentials are in 1Password under QA.",
        created_at: created(5, 10),
      },
    ]),
  );

  /* Engagement */
  out.push(
    ...insert("announcements", [
      {
        id: "ann_0",
        author_id: empId("E002"),
        title: "Deepavali: office closed, and sweets on the 6th",
        body: "The office is closed for Deepavali. Join us on the 6th at 4pm in the cafeteria for sweets and the rangoli contest — teams can sign up with Manoj.",
        pinned: true,
        created_at: created(2),
      },
      {
        id: "ann_1",
        author_id: empId("E001"),
        title: "Health insurance now covers parents-in-law",
        body: "From this month, the group policy covers parents-in-law within the same ₹5,00,000 family floater. Add dependants from your profile or ask Arjun.",
        pinned: false,
        created_at: created(6),
      },
      {
        id: "ann_2",
        author_id: empId("E003"),
        title: "Payroll engine v2 is live",
        body: "Last month's payroll ran on the new engine with zero manual fixes. Thanks Vikram, Farhan and Tanvi for the late nights.",
        pinned: false,
        created_at: created(11),
      },
      {
        id: "ann_3",
        author_id: empId("E012"),
        title: "Welcome Pallavi to the Mumbai sales team",
        body: "Pallavi joins us from an HR-tech company and will cover mid-market accounts in Pune.",
        pinned: false,
        created_at: created(15),
      },
    ]),
  );
  out.push(
    ...insert("kudos", [
      {
        id: "kd_0",
        from_id: empId("E003"),
        to_id: empId("E004"),
        value: "craft",
        message: "The keyboard navigation on the leave calendar is lovely. Customers noticed.",
        created_at: created(1),
      },
      {
        id: "kd_1",
        from_id: empId("E015"),
        to_id: empId("E016"),
        value: "customers",
        message: "Stayed late to walk Kaveri Foods through their first payroll in Kannada. They renewed the next day.",
        created_at: created(3),
      },
      {
        id: "kd_2",
        from_id: empId("E006"),
        to_id: empId("E008"),
        value: "ownership",
        message: "Fixed the 2am deploy failure before anyone even got paged.",
        created_at: created(4),
      },
      {
        id: "kd_3",
        from_id: empId("E002"),
        to_id: empId("E019"),
        value: "kindness",
        message: "Patiently helped three new joiners with their PF transfers this week.",
        created_at: created(6),
      },
      {
        id: "kd_4",
        from_id: empId("E009"),
        to_id: empId("E011"),
        value: "craft",
        message: "Research synthesis on expense claims was sharp and changed our roadmap.",
        created_at: created(8),
      },
      {
        id: "kd_5",
        from_id: empId("E012"),
        to_id: empId("E028"),
        value: "customers",
        message: "Built a custom integration demo overnight for the Pune prospect.",
        created_at: created(10),
      },
    ]),
  );
  out.push(
    ...insert("surveys", [
      {
        id: "srv_enps",
        title: `eNPS ${quarter}`,
        question: "How likely are you to recommend working here to a friend?",
        kind: "enps",
        status: "open",
        created_at: created(10),
      },
      {
        id: "srv_pulse",
        title: "Workload pulse",
        question: "How manageable was your workload this week?",
        kind: "pulse",
        status: "open",
        created_at: created(2),
      },
    ]),
  );
  const responders = DEMO_PEOPLE.filter((p) => !["E004", "E022", "E023"].includes(p.code) && p.status !== "exited");
  out.push(
    ...insert("survey_responses", [
      ...responders.slice(0, 19).map((p, i) => ({
        id: `sr_e_${i}`,
        survey_id: "srv_enps",
        employee_id: empId(p.code),
        score: [10, 9, 9, 8, 7, 10, 9, 6, 8, 9, 10, 5, 9, 7, 8, 9, 10, 4, 9][i]!,
        comment: i === 7 ? "Too many meetings on Mondays." : i === 0 ? "Great team and flexible hours." : null,
        created_at: created(9 - (i % 9)),
      })),
      ...responders.slice(3, 15).map((p, i) => ({
        id: `sr_p_${i}`,
        survey_id: "srv_pulse",
        employee_id: empId(p.code),
        score: [4, 3, 5, 2, 4, 3, 4, 5, 3, 2, 4, 4][i]!,
        comment: null,
        created_at: created(i % 2),
      })),
    ]),
  );

  out.push(
    ...insert(
      "policies",
      [...POLICIES, ...DEFAULT_POLICIES("Northwind Labs").filter((d) => d.title === "Code of conduct")].map((p, i) => ({
        id: `pol_${i}`,
        title: p.title,
        body: p.body,
      })),
    ),
  );

  out.push(
    ...insert("notifications", [
      { id: "nt_0", employee_id: empId("E003"), title: "Ananya requested 5 days of earned leave", href: "/approvals", read_at: null, created_at: created(0) },
      { id: "nt_1", employee_id: empId("E003"), title: "Rohan asked to correct attendance", href: "/approvals", read_at: null, created_at: created(2) },
      { id: "nt_2", employee_id: empId("E004"), title: "Kavya gave you kudos for craft", href: "/people/feed", read_at: null, created_at: created(1) },
      {
        id: "nt_3",
        employee_id: empId("E002"),
        title: "Zoya joins in 4 days — 7 onboarding tasks open",
        href: "/lifecycle",
        read_at: null,
        created_at: created(0),
      },
      { id: "nt_4", employee_id: empId("E005"), title: "Ritika Das applied for Product Designer", href: "/recruitment", read_at: null, created_at: created(1) },
      {
        id: "nt_5",
        employee_id: empId("E001"),
        title: `Payroll for ${thisMonth} is ready to run in 5 countries`,
        href: "/payroll",
        read_at: null,
        created_at: created(0),
      },
      { id: "nt_6", employee_id: empId("E033"), title: "Layla asked to swap a shift with Rami", href: "/approvals", read_at: null, created_at: created(1) },
      {
        id: "nt_7",
        employee_id: empId("E004"),
        title: "Arjun asked you to sign a confidentiality agreement",
        href: "/documents",
        read_at: null,
        created_at: created(2),
      },
      { id: "nt_8", employee_id: empId("E034"), title: "Next week's roster is drafted", href: "/shifts", read_at: null, created_at: created(0) },
    ]),
  );

  /* Documents, templates, signatures and acknowledgements */
  out.push(
    ...insert("document_templates", [
      { id: "tpl_offer", name: "Offer letter", kind: "offer", body: OFFER_TEMPLATE, created_at: created(400) },
      { id: "tpl_nda", name: "Confidentiality agreement", kind: "contract", body: NDA_TEMPLATE, created_at: created(400) },
      { id: "tpl_remote", name: "Remote work agreement", kind: "contract", body: REMOTE_TEMPLATE, created_at: created(200) },
    ]),
  );
  const fill = (tpl: string, code: string) => {
    const p = personBy.get(code)!;
    const o = officeOf(p);
    const mgr = p.mgr ? personBy.get(p.mgr)! : null;
    const money = new Intl.NumberFormat(o.country === "IN" ? "en-IN" : "en-GB", { style: "currency", currency: o.currency, maximumFractionDigits: 0 }).format(
      p.ctc,
    );
    const vars: Record<string, string> = {
      "employee.name": p.name,
      "employee.title": p.title,
      "employee.joinedOn": addDays(today, -p.joinedDaysAgo),
      "company.name": "Northwind Labs",
      "office.name": o.name,
      "office.country": { IN: "India", GB: "the United Kingdom", AE: "the UAE", SG: "Singapore", US: "the United States" }[o.country]!,
      "office.timezone": o.timezone,
      "salary.annual": money,
      "salary.currency": o.currency,
      "manager.name": mgr?.name ?? "the leadership team",
      today: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${today}T00:00:00Z`)),
      "custom.days": "3",
    };
    return tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k: string) => vars[k] ?? `{{${k}}}`);
  };
  type DocRow = { id: string; title: string; kind: string; employee_id: string | null; body: string; audience: string; requires_ack: boolean; d: number };
  const docRows: DocRow[] = [
    { id: "doc_coc", title: "Code of conduct", kind: "policy", employee_id: null, body: CODE_OF_CONDUCT, audience: "everyone", requires_ack: true, d: 45 },
    {
      id: "doc_handbook",
      title: "Employee handbook 2026",
      kind: "policy",
      employee_id: null,
      body: HANDBOOK,
      audience: "everyone",
      requires_ack: false,
      d: 300,
    },
    {
      id: "doc_offer_e023",
      title: "Offer letter — Zoya Khan",
      kind: "offer",
      employee_id: empId("E023"),
      body: fill(OFFER_TEMPLATE, "E023"),
      audience: "employee",
      requires_ack: false,
      d: 12,
    },
    {
      id: "doc_offer_e022",
      title: "Offer letter — Harsh Vardhan",
      kind: "offer",
      employee_id: empId("E022"),
      body: fill(OFFER_TEMPLATE, "E022"),
      audience: "employee",
      requires_ack: false,
      d: 25,
    },
    {
      id: "doc_nda_e022",
      title: "Confidentiality agreement — Harsh Vardhan",
      kind: "contract",
      employee_id: empId("E022"),
      body: fill(NDA_TEMPLATE, "E022"),
      audience: "employee",
      requires_ack: false,
      d: 4,
    },
    {
      id: "doc_nda_e004",
      title: "Confidentiality agreement — Rohan Desai",
      kind: "contract",
      employee_id: empId("E004"),
      body: fill(NDA_TEMPLATE, "E004"),
      audience: "employee",
      requires_ack: false,
      d: 2,
    },
    {
      id: "doc_remote_e034",
      title: "Remote work agreement — Layla Haddad",
      kind: "contract",
      employee_id: empId("E034"),
      body: fill(REMOTE_TEMPLATE, "E034"),
      audience: "employee",
      requires_ack: false,
      d: 30,
    },
  ];
  out.push(
    ...insert(
      "documents",
      docRows.map((d) => ({
        id: d.id,
        title: d.title,
        kind: d.kind,
        employee_id: d.employee_id,
        uploaded_by: empId("E002"),
        file_name: null,
        mime: "text/plain",
        size: new TextEncoder().encode(d.body).length,
        chunks: 0,
        body: d.body,
        sha256: sha256HexSync(d.body),
        audience: d.audience,
        requires_ack: d.requires_ack,
        contains_pay: d.employee_id && ["offer", "contract", "payroll"].includes(d.kind) ? 1 : 0,
        created_at: created(d.d),
      })),
    ),
  );
  // Scanned identity papers with expiry dates, so "Expiring soon" and the reminders have something to show.
  const scans = [
    { id: "doc_pass_e004", title: "Passport", who: "E004", file: "passport.txt", expires: addDays(today, 24), d: 300 },
    { id: "doc_visa_e022", title: "UK work visa", who: "E022", file: "brp-visa.txt", expires: addDays(today, -3), d: 380 },
    { id: "doc_dl_e010", title: "Driving licence", who: "E010", file: "driving-licence.txt", expires: addDays(today, 52), d: 200 },
    { id: "doc_pass_e002", title: "Passport", who: "E002", file: "passport.txt", expires: addDays(today, 900), d: 500 },
  ];
  const scanText = (title: string) => `${title} (demo placeholder: the real scan would be here).`;
  out.push(
    ...insert(
      "documents",
      scans.map((x) => ({
        id: x.id,
        title: x.title,
        kind: "identity",
        employee_id: empId(x.who),
        uploaded_by: empId(x.who),
        file_name: x.file,
        mime: "text/plain",
        size: new TextEncoder().encode(scanText(x.title)).length,
        chunks: 1,
        body: null,
        sha256: sha256HexSync(scanText(x.title)),
        audience: "employee",
        requires_ack: 0,
        contains_pay: 0,
        expires_on: x.expires,
        created_at: created(x.d),
      })),
    ),
    ...insert(
      "document_chunks",
      scans.map((x) => ({ document_id: x.id, idx: 0, data: btoa(scanText(x.title)) })),
    ),
  );
  const docHash = (id: string) => sha256HexSync(docRows.find((d) => d.id === id)!.body);
  const signature = "M10 40 C 30 10, 50 10, 60 35 S 90 60, 110 30 S 140 10, 160 38 M 60 45 L 150 45";
  out.push(
    ...insert("signature_requests", [
      {
        id: "sig_0",
        document_id: "doc_offer_e023",
        signer_id: empId("E023"),
        requested_by: empId("E002"),
        status: "pending",
        message: "Welcome aboard! Please sign your offer letter before your first day.",
        created_at: created(12),
      },
      {
        id: "sig_1",
        document_id: "doc_offer_e022",
        signer_id: empId("E022"),
        requested_by: empId("E002"),
        status: "signed",
        message: null,
        signed_name: "Harsh Vardhan",
        signature,
        signed_at: created(23, 21),
        ip: "203.0.113.24",
        user_agent: "Mozilla/5.0 (Android 15; Mobile)",
        document_hash: docHash("doc_offer_e022"),
        created_at: created(25),
      },
      {
        id: "sig_2",
        document_id: "doc_nda_e022",
        signer_id: empId("E022"),
        requested_by: empId("E002"),
        status: "pending",
        message: "Standard NDA for all engineers.",
        created_at: created(4),
      },
      {
        id: "sig_3",
        document_id: "doc_nda_e004",
        signer_id: empId("E004"),
        requested_by: empId("E002"),
        status: "pending",
        message: "We're refreshing NDAs for everyone with customer data access. Thanks!",
        created_at: created(2),
      },
      {
        id: "sig_4",
        document_id: "doc_remote_e034",
        signer_id: empId("E034"),
        requested_by: empId("E033"),
        status: "signed",
        message: null,
        signed_name: "Layla Haddad",
        signature,
        signed_at: created(29, 18),
        ip: "198.51.100.7",
        user_agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)",
        document_hash: docHash("doc_remote_e034"),
        created_at: created(30),
      },
    ]),
  );
  const ackers = DEMO_PEOPLE.filter((p) => p.status !== "exited" && !["E004", "E022", "E023", "E014", "E031", "E035", "E039"].includes(p.code));
  out.push(
    ...insert(
      "acknowledgements",
      ackers.map((p, i) => ({ document_id: "doc_coc", employee_id: empId(p.code), document_hash: docHash("doc_coc"), at: created(44 - (i % 40)) })),
    ),
  );

  return out;
}
