/**
 * Deterministic parts of the assistant: spotting sensitive messages, turning a
 * question into things the person can do next, and the in-app guide. Kept free
 * of server imports so it can be unit tested.
 */
import type { Role } from "@/db/schema";

export type AssistantAction = { label: string; href: string };
export type Persona = "admin" | "hr" | "manager" | "employee" | "recruiter";

export function personaFor(role: Role, reportCount: number): Persona {
  if (role === "employee" && reportCount > 0) return "manager";
  return role;
}

/* ---------------- Sensitive messages ---------------- */

export type Sensitive = { kind: "crisis" | "conduct" | "health" | "exit" };

const CRISIS = /\b(suicid\w*|kill (?:my ?self|myself)|end (?:my|it all)|self[- ]?harm|don'?t want to (?:live|be alive)|want to die)\b/i;
const CONDUCT =
  /\b(harass\w*|bully\w*|discriminat\w*|assault\w*|abus(?:e|ed|ive)|threat(?:en|ened|ening)?|unsafe at work|retaliat\w*|whistle ?blow\w*|sexual(?:ly)? (?:comment|advance|harass)|hostile)\b/i;
const HEALTH = /\b(pregnan\w*|miscarriage|diagnos\w*|cancer|depress\w*|anxiety|mental health|disabilit\w*|medical condition|therapy)\b/i;
const EXIT = /\b(resign\w*|quit(?:ting)?|notice period|being fired|laid off|layoff|termination|terminated)\b/i;

/** Messages that should reach a person rather than be handled by the model. Health and exit questions still get answers, just privately framed. */
export function detectSensitive(text: string): Sensitive | null {
  if (CRISIS.test(text)) return { kind: "crisis" };
  if (CONDUCT.test(text)) return { kind: "conduct" };
  if (HEALTH.test(text)) return { kind: "health" };
  if (EXIT.test(text)) return { kind: "exit" };
  return null;
}

/* ---------------- Next steps ---------------- */

type Rule = { test: RegExp; action: AssistantAction; personas?: Persona[] };

const RULES: Rule[] = [
  { test: /\b(leave|time off|holiday|vacation|day off|sick|wfh|work from home|pto)\b/i, action: { label: "Request time off", href: "/time-off" } },
  { test: /\b(expense|claim|reimburs\w*|receipt|internet bill)\b/i, action: { label: "Claim an expense", href: "/expenses" } },
  { test: /\b(payslip|salary|pay ?day|net pay|tax|pf|ctc|deduction)\b/i, action: { label: "Open payroll", href: "/payroll" } },
  { test: /\b(clock|attendance|check ?in|punch|late|regulari[sz]\w*)\b/i, action: { label: "Go to attendance", href: "/attendance" } },
  { test: /\b(shift|roster|swap|night shift|rota)\b/i, action: { label: "See shifts", href: "/shifts" } },
  { test: /\b(sign|signature|contract|offer letter|nda|document)\b/i, action: { label: "Open documents", href: "/documents" } },
  { test: /\b(laptop|asset|device|monitor|equipment)\b/i, action: { label: "See assets", href: "/assets" } },
  { test: /\b(goal|okr|review|appraisal|feedback|performance)\b/i, action: { label: "Goals & reviews", href: "/performance" } },
  { test: /\b(approv\w*|pending request)\b/i, action: { label: "Open approvals", href: "/approvals" }, personas: ["admin", "hr", "manager"] },
  {
    test: /\b(hire|hiring|candidate|job|opening|interview)\b/i,
    action: { label: "Open recruitment", href: "/recruitment" },
    personas: ["admin", "hr", "manager", "recruiter"],
  },
  {
    test: /\b(run payroll|payroll run|fx|exchange rate|payroll rule)\b/i,
    action: { label: "Payroll settings", href: "/settings/payroll" },
    personas: ["admin", "hr"],
  },
  {
    test: /\b(add (?:an? )?(?:employee|person|people)|invite|onboard\w*|import)\b/i,
    action: { label: "Add people", href: "/people" },
    personas: ["admin", "hr"],
  },
  { test: /\b(office|country|countries|branch)\b/i, action: { label: "Manage offices", href: "/settings/offices" }, personas: ["admin", "hr"] },
];

export function actionsFor(question: string, persona: Persona): AssistantAction[] {
  const out: AssistantAction[] = [];
  for (const r of RULES) {
    if (out.length >= 2) break;
    if (r.personas && !r.personas.includes(persona)) continue;
    if (r.test.test(question) && !out.some((a) => a.href === r.action.href)) out.push(r.action);
  }
  return out;
}

/* ---------------- Suggested questions per role and page ---------------- */

const BY_PERSONA: Record<Persona, string[]> = {
  employee: ["How many leave days do I have left?", "What's my next holiday?", "When is payday?", "Do I have anything to sign?"],
  manager: ["Who in my team is off today?", "What's waiting for my approval?", "How many leave days do I have left?", "How do I publish the roster?"],
  hr: ["What needs my attention today?", "How do I add a new office in another country?", "How do I run payroll?", "Which documents are unsigned?"],
  admin: [
    "What needs my attention today?",
    "How do I add a new office in another country?",
    "How do I import people from a spreadsheet?",
    "Which exchange rates are missing?",
  ],
  recruiter: ["Which jobs are open?", "How does resume matching work?", "How many leave days do I have left?", "Where do I add a candidate?"],
};

const BY_PAGE: [RegExp, string[]][] = [
  [/^\/time-off/, ["How many leave days do I have left?", "Can I take a half day?"]],
  [/^\/expenses/, ["Can I claim my home internet bill?", "When do expenses get paid back?"]],
  [/^\/payroll/, ["Explain my payslip deductions", "When is payday?"]],
  [/^\/shifts/, ["What are my shifts this week?", "How do I swap a shift?"]],
  [/^\/attendance/, ["I forgot to clock out yesterday. What do I do?", "What are my working hours?"]],
  [/^\/documents/, ["Do I have anything to sign?", "How do I send a contract for signature?"]],
  [/^\/settings\/payroll/, ["How do payroll rules work?", "How do I add a tax bracket?"]],
  [/^\/settings/, ["How do I add a holiday for one office?", "How do I change the company language?"]],
  [/^\/recruitment/, ["How does resume matching work?", "How do I move a candidate to offer?"]],
];

export function suggestionsFor(persona: Persona, page: string | null | undefined): string[] {
  const pageQs = BY_PAGE.find(([re]) => page && re.test(page))?.[1] ?? [];
  return [...new Set([...pageQs, ...BY_PERSONA[persona]])].slice(0, 4);
}

/* ---------------- How the app works ---------------- */

export type GuideEntry = { title: string; body: string; href: string; personas?: Persona[] };

const STAFF: Persona[] = ["admin", "hr"];
const LEADS: Persona[] = ["admin", "hr", "manager"];

export const GUIDE: GuideEntry[] = [
  {
    title: "Requesting time off",
    href: "/time-off",
    body: "Open Time off, pick the leave type and dates, add a reason and send. Half days are a checkbox. Your manager gets it in Approvals; you'll get a notification when they decide. Balances shown are for your office's country.",
  },
  {
    title: "Clocking in and out",
    href: "/attendance",
    body: "Use the clock card on Home or Attendance. Times use your office's time zone. If you forgot to clock, open Attendance and ask for a correction (regularisation) for that day; your manager approves it.",
  },
  {
    title: "Claiming expenses",
    href: "/expenses",
    body: "Open Expenses, add the amount, currency, date and what it was for. Claims go to your manager, then the People team pays approved claims with the next payroll.",
  },
  {
    title: "Payslips",
    href: "/payroll",
    body: "Finalised payslips appear under Payroll. Each shows earnings, deductions and employer contributions under your country's rules. Ask HR if something looks wrong.",
  },
  {
    title: "Shifts and swaps",
    href: "/shifts",
    body: "Shifts shows your published roster. To swap, pick one of your shifts, choose a colleague's shift and send the request; they accept, then a manager approves it in Approvals.",
  },
  {
    title: "Signing documents",
    href: "/documents",
    body: "Documents waiting for you have a badge in the menu. Open one, read it, type your name and draw your signature. Signed copies stay in Documents.",
  },
  {
    title: "Getting help from a person",
    href: "/helpdesk",
    body: "Raise a Helpdesk ticket. HR or IT pick it up depending on the topic. You can also press “Talk to a person” in this chat to turn the conversation into a ticket.",
  },
  {
    title: "Language and theme",
    href: "/home",
    body: "Use the language menu in the top bar to switch between English, Hindi, Arabic, Spanish and French. Arabic switches the layout right to left.",
  },
  {
    title: "Approving requests",
    href: "/approvals",
    personas: LEADS,
    body: "Approvals collects leave, expense, attendance corrections and shift swaps from your team. Approve or decline each one; people are notified straight away.",
  },
  {
    title: "Planning the roster",
    href: "/shifts",
    personas: LEADS,
    body: "In Shifts, switch to the planner, drag shifts onto days for each person, then Publish so the team can see them. Unpublished changes are only visible to managers.",
  },
  {
    title: "Adding people",
    href: "/people",
    personas: STAFF,
    body: "In People, add one person with their office, manager and annual pay, or import a CSV in Setup. Each person gets an access link to set their password; copy it and send it to them.",
  },
  {
    title: "Offices and countries",
    href: "/settings/offices",
    personas: STAFF,
    body: "Settings → Offices adds an office with its city, country, time zone, currency and weekend. A new country brings its leave types, public holidays and payroll rules automatically.",
  },
  {
    title: "Running payroll",
    href: "/payroll",
    personas: STAFF,
    body: "Payroll → Run payroll for a month and country creates a draft from salaries, attendance and approved expenses. Check it, then finalise to publish payslips. Company totals need exchange rates for each currency.",
  },
  {
    title: "Payroll rules",
    href: "/settings/payroll",
    personas: STAFF,
    body: "Settings → Payroll holds each country's rules: salary components, employer contributions, deductions and income tax brackets. Presets exist for India, the US, the UK, the UAE and Singapore; the live preview shows a payslip as you edit.",
  },
  {
    title: "Exchange rates",
    href: "/settings",
    personas: STAFF,
    body: "Settings → Company lists exchange rates into your reporting currency. Totals in payroll, analytics and assets show “—” until a rate is set for every currency you pay in.",
  },
  {
    title: "Holidays and leave types",
    href: "/settings/time-off",
    personas: STAFF,
    body: "Settings → Time off manages leave types and public holidays per country, or for one office only for regional holidays.",
  },
  {
    title: "Sending documents for signature",
    href: "/documents",
    personas: STAFF,
    body: "In Documents, upload a file or fill a template (offer letter, NDA), choose who signs, and send. You'll see who has signed and can remind people.",
  },
  {
    title: "Recruitment",
    href: "/recruitment",
    personas: ["admin", "hr", "manager", "recruiter"],
    body: "Recruitment lists open jobs. Add candidates with their resume text; the match score compares it with the job's requirements. Drag candidates through stages to offer.",
  },
  {
    title: "What people ask the assistant",
    href: "/settings/assistant",
    personas: STAFF,
    body: "Settings → Assistant shows the questions people ask most, the ones it couldn't answer, and how helpful answers were rated, so you can add missing policies.",
  },
  {
    title: "Getting started as an admin",
    href: "/setup",
    personas: STAFF,
    body: "After sign-up, the setup steps walk you through company basics, offices (each with its own country, currency, time zone and weekend), departments and importing people from a spreadsheet. Then check Settings → Leave & holidays and Payroll rules for each country, and invite your team; each person gets a link to set their password.",
  },
  {
    title: "Importing people from a spreadsheet",
    href: "/setup",
    personas: STAFF,
    body: "Paste rows with name, email and title; team, office, manager_email, joined_on, annual_pay and role are optional. HR+ checks every row first and lists problems by line number, then adds the valid ones and sends invite links.",
  },
  {
    title: "Plans and billing",
    href: "/settings/billing",
    personas: ["admin"],
    body: "Free covers every feature for up to 10 active people. Growth is per active person a month, with 2 months free on yearly billing, paid through Razorpay with a GST invoice. Settings → Plan & billing shows your plan, trial days left, headcount and invoices, and lets you upgrade or cancel. Cancelling keeps Growth until the end of the paid period, and nothing is ever locked.",
  },
  {
    title: "Passports, visas and expiry reminders",
    href: "/documents",
    body: "When you upload an identity document, add its Valid until date (or set it later on the document page). HR+ reminds you and HR 60, 30 and 7 days before, and on the day. HR sees everything expiring soon on Documents.",
  },
  {
    title: "Two-step sign-in",
    href: "/account",
    body: "Turn it on in My profile → Two-step sign-in with any authenticator app. Each 6-digit code works once. If you lose your phone, an admin can reset it for you.",
  },
  {
    title: "Exporting your data",
    href: "/account",
    body: "Anyone can download their own records from My profile. Admins can export the whole company from Settings → Company, and HR can download CSVs (people, attendance, leave, payroll) from each page's Export button.",
  },
];

/** URL-friendly name for a guide entry (help centre pages). */
export const guideSlug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function guideFor(persona: Persona): GuideEntry[] {
  return GUIDE.filter((g) => !g.personas || g.personas.includes(persona));
}

/** Whether a question is about using HR+ itself rather than a policy or the person's data. */
export const isHowTo = (q: string) => /\b(how (?:do|can|to)|where (?:do|can|is)|what is the (?:way|button)|steps? to)\b/i.test(q);

/* ---------------- Reading the model's answer ---------------- */

/** Where the trailing "Sources: …" line starts (models sometimes bold it). */
export const SOURCES_MARK = /\n?[ \t]*\**[ \t]*Sources?[ \t]*\**[ \t]*:/i;

/** Splits an answer into the text to show and the source ids it cites. */
export function splitSources(full: string): { body: string; ids: string[]; none: boolean } {
  const m = full.match(SOURCES_MARK);
  if (!m) return { body: full.trim(), ids: [], none: false };
  const tail = full.slice(m.index! + m[0].length).replace(/\*/g, "");
  return {
    body: full.slice(0, m.index).trim(),
    ids: tail
      .split(/[,\s]+/)
      .map((s) => s.replace(/[[\]().]/g, "").trim())
      .filter(Boolean),
    none: /^\s*none\b/i.test(tail),
  };
}

/* ---------------- Doing things: prefilled leave requests ---------------- */

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function addDaysIso(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Finds dates in plain English relative to `today`: "tomorrow", "friday", "next monday", "15 jan", "2026-12-24". */
export function parseDates(text: string, today: string): string[] {
  const out: string[] = [];
  const s = text.toLowerCase();
  for (const m of s.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)) out.push(m[1]!);
  for (const m of s.matchAll(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/g,
  )) {
    const day = Number(m[1] ?? m[4]);
    const mon = MONTHS.indexOf((m[2] ?? m[3])!);
    let y = Number(today.slice(0, 4));
    let iso = `${y}-${String(mon + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (iso < today) iso = `${++y}${iso.slice(4)}`;
    if (day >= 1 && day <= 31) out.push(iso);
  }
  if (/\btoday\b/.test(s)) out.push(today);
  if (/\btomorrow\b/.test(s)) out.push(addDaysIso(today, 1));
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  for (const m of s.matchAll(/\b(next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/g)) {
    let diff = (DAYS.indexOf(m[2]!) - dow + 7) % 7 || 7;
    if (m[1]) diff += diff < 7 ? 7 : 0;
    out.push(addDaysIso(today, diff));
  }
  return [...new Set(out)].sort();
}

/** "Apply leave tomorrow", "book friday off", "take 24 dec to 26 dec as casual leave" → a prefilled request link. */
export function leaveIntent(question: string, today: string, types: { code: string; name: string }[]): AssistantAction | null {
  if (!/\b(apply|book|take|request|need|want)\b.*\b(leave|off|holiday|vacation|pto|sick)\b|\b(leave|off)\b.*\b(on|from|for)\b/i.test(question)) return null;
  const dates = parseDates(question, today);
  if (!dates.length) return null;
  const type = types.find((t) => new RegExp(`\\b(${t.code}|${t.name.split(" ")[0]})\\b`, "i").test(question));
  const q = new URLSearchParams({ new: "1", from: dates[0]!, to: dates[dates.length - 1]! });
  if (type) q.set("type", type.code);
  return { label: dates.length > 1 ? `Request ${dates[0]} to ${dates[dates.length - 1]}` : `Request ${dates[0]}`, href: `/time-off?${q}` };
}
