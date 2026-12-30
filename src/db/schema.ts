/**
 * Schema of one company's database. Every company (organisation) gets its own
 * SQLite database inside a Durable Object, so nothing here needs an org id:
 * isolation between companies is physical, not a WHERE clause.
 */
import { sqliteTable, text, integer, real, uniqueIndex, index } from "drizzle-orm/sqlite-core";

export const ROLES = ["admin", "hr", "manager", "employee", "recruiter"] as const;
export type Role = (typeof ROLES)[number];

const now = () => new Date().toISOString();
const createdAt = () => text("created_at").notNull().$defaultFn(now);
/** Goes up by one on every edit from a form, so two people saving at once can't silently overwrite each other. */
const version = () => integer("version").notNull().default(1);

/* ---------------- Company ---------------- */

/** One row, id = "org". */
export const orgSettings = sqliteTable("org_settings", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  version: version(),
  industry: text("industry").notNull().default("technology"),
  size: text("size").notNull().default("11-50"),
  country: text("country").notNull(), // ISO 3166-1 alpha-2, headquarters
  currency: text("currency").notNull(), // ISO 4217, reporting currency
  timezone: text("timezone").notNull(),
  locale: text("locale").notNull(), // number and date formatting, e.g. en-IN
  language: text("language").notNull().default("en"), // default UI language
  weekStart: integer("week_start").notNull().default(1), // 0 = Sunday, 1 = Monday, 6 = Saturday
  /** Exchange rates into the reporting currency, e.g. {"USD": 88}. JSON. */
  fxRates: text("fx_rates").notNull().default("{}"),
  setupStep: integer("setup_step").notNull().default(0),
  setupDone: integer("setup_done", { mode: "boolean" }).notNull().default(false),
  features: text("features").notNull().default('{"shifts":true,"documents":true}'), // JSON flags
  isDemo: integer("is_demo", { mode: "boolean" }).notNull().default(false),
  /** When a second approval from the People team is needed. JSON, see lib/approvals.ts. */
  approvalRules: text("approval_rules").notNull().default("{}"),
  /** Which managers can see their people's pay: "none", "direct" reports, or the whole "chain" below them. */
  managerPayView: text("manager_pay_view", { enum: ["none", "direct", "chain"] })
    .notNull()
    .default("chain"),
  createdAt: createdAt(),
});

export const offices = sqliteTable("offices", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  country: text("country").notNull(),
  timezone: text("timezone").notNull(),
  currency: text("currency").notNull(),
  /** Weekend days, comma-separated 0-6 (0 = Sunday). */
  weekend: text("weekend").notNull().default("0,6"),
  isHq: integer("is_hq", { mode: "boolean" }).notNull().default(false),
  hue: integer("hue").notNull().default(200),
  /** Office location; with a radius, office clock-ins must be within it (geofence). */
  lat: real("lat"),
  lng: real("lng"),
  radiusM: integer("radius_m"),
  /** Ask for a selfie when clocking in at this office. */
  requireSelfie: integer("require_selfie", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
});

/* ---------------- People ---------------- */

export const departments = sqliteTable("departments", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  hue: integer("hue").notNull().default(220),
});

export const employees = sqliteTable(
  "employees",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    version: version(),
    role: text("role", { enum: ROLES }).notNull().default("employee"),
    /** HR people only see and change pay when an admin gives them this. Admins always can. */
    compAccess: integer("comp_access", { mode: "boolean" }).notNull().default(false),
    /** Pay hidden from everyone but admins and the person (founders, HR head). */
    payConfidential: integer("pay_confidential", { mode: "boolean" }).notNull().default(false),
    /** Pay band (see payBands): gives a compa-ratio and the range the person can see. */
    bandId: text("band_id"),
    title: text("title").notNull(),
    departmentId: text("department_id").references(() => departments.id),
    managerId: text("manager_id"),
    officeId: text("office_id").references(() => offices.id),
    location: text("location").notNull().default(""), // city, kept in step with the office
    employmentType: text("employment_type", { enum: ["full_time", "part_time", "contract", "intern"] })
      .notNull()
      .default("full_time"),
    status: text("status", { enum: ["active", "onboarding", "offboarding", "exited"] })
      .notNull()
      .default("active"),
    joinedOn: text("joined_on").notNull(),
    exitOn: text("exit_on"),
    birthday: text("birthday"),
    bio: text("bio"),
    skills: text("skills"),
    hue: integer("hue").notNull().default(200),
    language: text("language"), // UI language override; null = company default
    passwordHash: text("password_hash"),
    inviteToken: text("invite_token"),
    inviteExpiresAt: text("invite_expires_at"),
    lastSeenAt: text("last_seen_at"),
    /* Self-service details (changes go through approval, see profile_changes). */
    personalEmail: text("personal_email"),
    address: text("address"),
    emergencyName: text("emergency_name"),
    emergencyPhone: text("emergency_phone"),
    bankName: text("bank_name"),
    bankAccount: text("bank_account"),
    /** IFSC, sort code, routing number or SWIFT, depending on the country. */
    bankCode: text("bank_code"),
    /** JSON of statutory numbers by key, e.g. {"uan": "...", "pan": "...", "ni": "..."}. */
    statutoryIds: text("statutory_ids"),
    probationEndsOn: text("probation_ends_on"),
    emailVerifiedAt: text("email_verified_at"),
    emailToken: text("email_token"),
    emailAlerts: integer("email_alerts", { mode: "boolean" }).notNull().default(true),
    /** Two-factor sign-in (TOTP). */
    totpSecret: text("totp_secret"),
    totpEnabled: integer("totp_enabled", { mode: "boolean" }).notNull().default(false),
    /** The 30-second step of the last code accepted, so the same code can't be used twice. */
    totpLastStep: integer("totp_last_step"),
    /** Someone who approves on this person's behalf while they're away. */
    delegateId: text("delegate_id"),
    delegateUntil: text("delegate_until"),
    /** Secret part of this person's calendar feed URL. */
    calendarToken: text("calendar_token"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("employees_code_idx").on(t.code),
    uniqueIndex("employees_email_idx").on(t.email),
    index("employees_manager_idx").on(t.managerId),
    index("employees_invite_idx").on(t.inviteToken),
  ],
);

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  expiresAt: text("expires_at").notNull(),
  createdAt: createdAt(),
});

/* ---------------- Time off ---------------- */

export const leaveTypes = sqliteTable("leave_types", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull(),
  annualQuota: real("annual_quota").notNull(),
  paid: integer("paid", { mode: "boolean" }).notNull().default(true),
  country: text("country"), // null = offered in every country
  hue: integer("hue").notNull().default(160),
  /** "annual": whole quota on 1 January; "monthly": quota/12 earned each month. */
  accrual: text("accrual", { enum: ["annual", "monthly"] })
    .notNull()
    .default("annual"),
  /** Unused days that roll into next year, at most this many. */
  carryForwardMax: real("carry_forward_max").notNull().default(0),
  /** Unused days can be paid out when someone leaves. */
  encashable: integer("encashable", { mode: "boolean" }).notNull().default(false),
  /** Can be taken during probation. */
  duringProbation: integer("during_probation", { mode: "boolean" }).notNull().default(true),
  /** Count weekends and holidays inside a request (the "sandwich" rule). */
  countNonWorking: integer("count_non_working", { mode: "boolean" }).notNull().default(false),
  /** Days of notice needed before the start date. */
  noticeDays: integer("notice_days").notNull().default(0),
  /** Comp-off: balance comes only from credits earned by working on days off. */
  creditOnly: integer("credit_only", { mode: "boolean" }).notNull().default(false),
});

/** Extra leave days: comp-off earned for working a holiday or weekend, or manual grants. */
export const leaveCredits = sqliteTable("leave_credits", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  leaveTypeId: text("leave_type_id")
    .notNull()
    .references(() => leaveTypes.id, { onDelete: "cascade" }),
  days: real("days").notNull(),
  reason: text("reason").notNull(),
  workedOn: text("worked_on"),
  expiresOn: text("expires_on"),
  status: text("status", { enum: ["pending", "approved", "rejected"] })
    .notNull()
    .default("approved"),
  approverId: text("approver_id"),
  createdAt: createdAt(),
});

export const leaveRequests = sqliteTable(
  "leave_requests",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    leaveTypeId: text("leave_type_id")
      .notNull()
      .references(() => leaveTypes.id),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    days: real("days").notNull(),
    halfDay: integer("half_day", { mode: "boolean" }).notNull().default(false),
    reason: text("reason").notNull(),
    status: text("status", { enum: ["pending", "approved", "rejected", "cancelled"] })
      .notNull()
      .default("pending"),
    /** 1 = waiting for the manager, 2 = waiting for the People team. */
    step: integer("step").notNull().default(1),
    firstApproverId: text("first_approver_id"),
    approverId: text("approver_id"),
    decisionNote: text("decision_note"),
    decidedAt: text("decided_at"),
    createdAt: createdAt(),
  },
  (t) => [index("leave_employee_idx").on(t.employeeId), index("leave_status_idx").on(t.status)],
);

export const holidays = sqliteTable(
  "holidays",
  {
    id: text("id").primaryKey(),
    date: text("date").notNull(),
    name: text("name").notNull(),
    optional: integer("optional", { mode: "boolean" }).notNull().default(false),
    country: text("country"), // null = every country
    officeId: text("office_id"), // null = every office in that country (regional holidays name one office)
  },
  (t) => [index("holidays_date_idx").on(t.date)],
);

/* ---------------- Attendance and shifts ---------------- */

export const attendance = sqliteTable(
  "attendance",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    date: text("date").notNull(),
    checkIn: text("check_in"),
    checkOut: text("check_out"),
    mode: text("mode", { enum: ["office", "remote", "field"] })
      .notNull()
      .default("office"),
    lat: real("lat"),
    lng: real("lng"),
    note: text("note"),
    /** Small JPEG data URL taken at clock-in, when the office asks for one. */
    selfie: text("selfie"),
    /** app, device (biometric import) or correction. */
    source: text("source").notNull().default("app"),
  },
  (t) => [uniqueIndex("attendance_emp_date_idx").on(t.employeeId, t.date)],
);

export const regularizations = sqliteTable("regularizations", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id")
    .notNull()
    .references(() => employees.id),
  date: text("date").notNull(),
  checkIn: text("check_in").notNull(),
  checkOut: text("check_out").notNull(),
  reason: text("reason").notNull(),
  status: text("status", { enum: ["pending", "approved", "rejected"] })
    .notNull()
    .default("pending"),
  approverId: text("approver_id"),
  decidedAt: text("decided_at"),
  createdAt: createdAt(),
});

export const shifts = sqliteTable("shifts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull(), // short label shown in the roster grid, e.g. "M"
  start: text("start").notNull(), // HH:MM, office local time
  end: text("end").notNull(), // HH:MM; earlier than start = ends next day
  breakMinutes: integer("break_minutes").notNull().default(60),
  officeId: text("office_id"), // null = any office
  hue: integer("hue").notNull().default(210),
  archived: integer("archived", { mode: "boolean" }).notNull().default(false),
});

export const rosterEntries = sqliteTable(
  "roster_entries",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    shiftId: text("shift_id").references(() => shifts.id), // null = day off
    published: integer("published", { mode: "boolean" }).notNull().default(false),
    note: text("note"),
    updatedBy: text("updated_by"),
    updatedAt: text("updated_at").notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("roster_emp_date_idx").on(t.employeeId, t.date), index("roster_date_idx").on(t.date)],
);

export const shiftSwaps = sqliteTable("shift_swaps", {
  id: text("id").primaryKey(),
  requesterId: text("requester_id")
    .notNull()
    .references(() => employees.id),
  date: text("date").notNull(),
  withId: text("with_id")
    .notNull()
    .references(() => employees.id), // colleague who takes the requester's shift (and gives theirs)
  reason: text("reason").notNull(),
  colleagueAccepted: integer("colleague_accepted", { mode: "boolean" }).notNull().default(false),
  status: text("status", { enum: ["pending", "approved", "rejected", "cancelled"] })
    .notNull()
    .default("pending"),
  approverId: text("approver_id"),
  decidedAt: text("decided_at"),
  createdAt: createdAt(),
});

/* ---------------- Money ---------------- */

export const expenses = sqliteTable("expenses", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id")
    .notNull()
    .references(() => employees.id),
  category: text("category", { enum: ["travel", "meals", "internet", "equipment", "learning", "other"] }).notNull(),
  amount: real("amount").notNull(),
  currency: text("currency").notNull(),
  spentOn: text("spent_on").notNull(),
  description: text("description").notNull(),
  status: text("status", { enum: ["pending", "approved", "rejected", "reimbursed"] })
    .notNull()
    .default("pending"),
  step: integer("step").notNull().default(1),
  firstApproverId: text("first_approver_id"),
  approverId: text("approver_id"),
  decidedAt: text("decided_at"),
  createdAt: createdAt(),
});

export const salaryStructures = sqliteTable("salary_structures", {
  employeeId: text("employee_id")
    .primaryKey()
    .references(() => employees.id),
  /** Annual pay in `currency`. In countries where pay is quoted as cost to company (India), this is CTC. */
  annualPay: real("annual_pay").notNull(),
  currency: text("currency").notNull(),
  /** Per-person payroll options, JSON: e.g. {"cpf": true} in Singapore, {"stateTaxRate": 4.5} in the US. */
  options: text("options").notNull().default("{}"),
  effectiveFrom: text("effective_from").notNull(),
});

/** Editable payroll rules per country. See src/lib/payroll/engine.ts for the shape. */
export const payrollRules = sqliteTable("payroll_rules", {
  country: text("country").primaryKey(),
  rules: text("rules").notNull(), // JSON
  updatedBy: text("updated_by"),
  updatedAt: text("updated_at").notNull().$defaultFn(now),
});

export const payrollRuns = sqliteTable(
  "payroll_runs",
  {
    id: text("id").primaryKey(),
    month: text("month").notNull(), // YYYY-MM
    country: text("country").notNull(),
    currency: text("currency").notNull(),
    status: text("status", { enum: ["draft", "finalized"] })
      .notNull()
      .default("draft"),
    createdBy: text("created_by").notNull(),
    finalizedAt: text("finalized_at"),
    aiReview: text("ai_review"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("payroll_run_month_country_idx").on(t.month, t.country)],
);

export type PayLine = { code: string; label: string; amount: number };

export const payslips = sqliteTable(
  "payslips",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => payrollRuns.id, { onDelete: "cascade" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    currency: text("currency").notNull(),
    daysInPeriod: real("days_in_period").notNull(),
    daysPayable: real("days_payable").notNull(),
    earnings: text("earnings").notNull(), // JSON PayLine[]
    deductions: text("deductions").notNull(), // JSON PayLine[]
    employer: text("employer").notNull(), // JSON PayLine[], employer contributions
    reimbursements: real("reimbursements").notNull().default(0),
    gross: real("gross").notNull(),
    totalDeductions: real("total_deductions").notNull(),
    net: real("net").notNull(),
    employerCost: real("employer_cost").notNull(),
  },
  (t) => [uniqueIndex("payslip_run_emp_idx").on(t.runId, t.employeeId)],
);

/* ---------------- Assets ---------------- */

export const assets = sqliteTable("assets", {
  id: text("id").primaryKey(),
  tag: text("tag").notNull(),
  name: text("name").notNull(),
  category: text("category", { enum: ["laptop", "monitor", "phone", "accessory", "furniture", "vehicle", "tool", "uniform"] }).notNull(),
  serial: text("serial"),
  status: text("status", { enum: ["available", "assigned", "repair", "retired"] })
    .notNull()
    .default("available"),
  assignedTo: text("assigned_to"),
  assignedOn: text("assigned_on"),
  officeId: text("office_id"),
  cost: real("cost").notNull().default(0),
  currency: text("currency").notNull(),
});

/* ---------------- Recruiting ---------------- */

export const jobs = sqliteTable("jobs", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  departmentId: text("department_id").references(() => departments.id),
  officeId: text("office_id"),
  location: text("location").notNull(),
  workMode: text("work_mode", { enum: ["onsite", "hybrid", "remote"] })
    .notNull()
    .default("hybrid"),
  description: text("description").notNull(),
  requirements: text("requirements").notNull(),
  openings: integer("openings").notNull().default(1),
  status: text("status", { enum: ["open", "paused", "closed"] })
    .notNull()
    .default("open"),
  hiringManagerId: text("hiring_manager_id"),
  createdAt: createdAt(),
});

export const CANDIDATE_STAGES = ["applied", "screening", "interview", "offer", "hired", "rejected"] as const;

export const candidates = sqliteTable("candidates", {
  id: text("id").primaryKey(),
  jobId: text("job_id")
    .notNull()
    .references(() => jobs.id),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  source: text("source").notNull().default("Careers page"),
  resumeText: text("resume_text").notNull(),
  stage: text("stage", { enum: CANDIDATE_STAGES }).notNull().default("applied"),
  matchScore: integer("match_score"),
  matchSummary: text("match_summary"), // JSON
  createdAt: createdAt(),
});

/* ---------------- Lifecycle ---------------- */

export const lifecycleTasks = sqliteTable("lifecycle_tasks", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["onboarding", "offboarding"] }).notNull(),
  title: text("title").notNull(),
  ownerRole: text("owner_role", { enum: ROLES }).notNull(),
  dueOn: text("due_on").notNull(),
  doneAt: text("done_at"),
  sort: integer("sort").notNull().default(0),
});

/* ---------------- Performance ---------------- */

export const objectives = sqliteTable("objectives", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => employees.id),
  title: text("title").notNull(),
  quarter: text("quarter").notNull(),
  createdAt: createdAt(),
});

export const keyResults = sqliteTable("key_results", {
  id: text("id").primaryKey(),
  objectiveId: text("objective_id")
    .notNull()
    .references(() => objectives.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  start: real("start").notNull().default(0),
  target: real("target").notNull(),
  current: real("current").notNull().default(0),
  unit: text("unit").notNull().default("%"),
});

export const reviews = sqliteTable("reviews", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id")
    .notNull()
    .references(() => employees.id),
  reviewerId: text("reviewer_id")
    .notNull()
    .references(() => employees.id),
  cycle: text("cycle").notNull(),
  rating: integer("rating"),
  strengths: text("strengths"),
  growth: text("growth"),
  summary: text("summary"),
  status: text("status", { enum: ["draft", "submitted"] })
    .notNull()
    .default("draft"),
  createdAt: createdAt(),
});

/* ---------------- Helpdesk ---------------- */

export const tickets = sqliteTable("tickets", {
  id: text("id").primaryKey(),
  number: integer("number").notNull(),
  requesterId: text("requester_id")
    .notNull()
    .references(() => employees.id),
  subject: text("subject").notNull(),
  description: text("description").notNull(),
  category: text("category", { enum: ["IT", "HR", "Payroll", "Facilities", "General"] })
    .notNull()
    .default("General"),
  priority: text("priority", { enum: ["low", "medium", "high"] })
    .notNull()
    .default("medium"),
  status: text("status", { enum: ["open", "in_progress", "resolved"] })
    .notNull()
    .default("open"),
  assigneeId: text("assignee_id"),
  triagedBy: text("triaged_by", { enum: ["ai", "rules", "person"] }),
  createdAt: createdAt(),
  updatedAt: text("updated_at").notNull().$defaultFn(now),
});

export const ticketComments = sqliteTable("ticket_comments", {
  id: text("id").primaryKey(),
  ticketId: text("ticket_id")
    .notNull()
    .references(() => tickets.id, { onDelete: "cascade" }),
  authorId: text("author_id")
    .notNull()
    .references(() => employees.id),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

/* ---------------- Engagement ---------------- */

/**
 * Everything on the company feed: social posts, announcements, polls and
 * private heads-ups. Who it's for is `audience`; the people it actually went
 * to (and who read or acknowledged it) are in `post_recipients`.
 */
export const POST_KINDS = ["post", "announcement", "poll", "heads_up"] as const;
export type Audience = { all?: boolean; departments?: string[]; offices?: string[]; roles?: Role[]; people?: string[]; team?: boolean };

export const announcements = sqliteTable(
  "announcements",
  {
    id: text("id").primaryKey(),
    authorId: text("author_id")
      .notNull()
      .references(() => employees.id),
    kind: text("kind", { enum: POST_KINDS }).notNull().default("announcement"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
    /** JSON `Audience`. */
    audience: text("audience").notNull().default('{"all":true}'),
    requiresAck: integer("requires_ack", { mode: "boolean" }).notNull().default(false),
    /** Emails people even if they turned email alerts off. */
    urgent: integer("urgent", { mode: "boolean" }).notNull().default(false),
    allowComments: integer("allow_comments", { mode: "boolean" }).notNull().default(true),
    /** Null: publish now. Otherwise sent at the first moment after this time. */
    publishAt: text("publish_at"),
    expiresAt: text("expires_at"),
    /** Recipients and notifications created. */
    delivered: integer("delivered", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("announcements_due_idx").on(t.delivered, t.publishAt)],
);

export const postRecipients = sqliteTable(
  "post_recipients",
  {
    postId: text("post_id").notNull(),
    employeeId: text("employee_id").notNull(),
    readAt: text("read_at"),
    ackAt: text("ack_at"),
  },
  (t) => [uniqueIndex("post_recipients_pk").on(t.postId, t.employeeId), index("post_recipients_emp_idx").on(t.employeeId)],
);

export const postReactions = sqliteTable(
  "post_reactions",
  {
    postId: text("post_id").notNull(),
    employeeId: text("employee_id").notNull(),
    emoji: text("emoji").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("post_reactions_pk").on(t.postId, t.employeeId, t.emoji)],
);

export const postComments = sqliteTable(
  "post_comments",
  {
    id: text("id").primaryKey(),
    postId: text("post_id").notNull(),
    authorId: text("author_id").notNull(),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("post_comments_post_idx").on(t.postId)],
);

export const pollOptions = sqliteTable("poll_options", {
  id: text("id").primaryKey(),
  postId: text("post_id").notNull(),
  label: text("label").notNull(),
  idx: integer("idx").notNull(),
});

export const pollVotes = sqliteTable(
  "poll_votes",
  {
    postId: text("post_id").notNull(),
    optionId: text("option_id").notNull(),
    employeeId: text("employee_id").notNull(),
  },
  (t) => [uniqueIndex("poll_votes_pk").on(t.postId, t.employeeId)],
);

/** One photo per post, resized in the browser before upload. */
export const postMedia = sqliteTable("post_media", {
  id: text("id").primaryKey(),
  postId: text("post_id").notNull(),
  mime: text("mime").notNull(),
  data: text("data").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
});

/** Birthday, work-anniversary and welcome wishes. One per person, occasion and year. */
export const wishes = sqliteTable(
  "wishes",
  {
    id: text("id").primaryKey(),
    fromId: text("from_id").notNull(),
    toId: text("to_id").notNull(),
    kind: text("kind", { enum: ["birthday", "anniversary", "welcome"] }).notNull(),
    year: integer("year").notNull(),
    message: text("message").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("wishes_once").on(t.fromId, t.toId, t.kind, t.year), index("wishes_to_idx").on(t.toId)],
);

export const KUDOS_VALUES = ["ownership", "craft", "kindness", "customers"] as const;

export const kudos = sqliteTable("kudos", {
  id: text("id").primaryKey(),
  fromId: text("from_id")
    .notNull()
    .references(() => employees.id),
  toId: text("to_id")
    .notNull()
    .references(() => employees.id),
  value: text("value", { enum: KUDOS_VALUES }).notNull(),
  message: text("message").notNull(),
  createdAt: createdAt(),
});

export const surveys = sqliteTable("surveys", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  question: text("question").notNull(),
  kind: text("kind", { enum: ["enps", "pulse"] }).notNull(),
  status: text("status", { enum: ["open", "closed"] })
    .notNull()
    .default("open"),
  createdAt: createdAt(),
});

export const surveyResponses = sqliteTable(
  "survey_responses",
  {
    id: text("id").primaryKey(),
    surveyId: text("survey_id")
      .notNull()
      .references(() => surveys.id, { onDelete: "cascade" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    score: integer("score").notNull(),
    comment: text("comment"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("survey_once_idx").on(t.surveyId, t.employeeId)],
);

/* ---------------- Documents and e-signatures ---------------- */

export const DOCUMENT_KINDS = ["policy", "contract", "offer", "payroll", "identity", "certificate", "other"] as const;

export const documents = sqliteTable(
  "documents",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    kind: text("kind", { enum: DOCUMENT_KINDS }).notNull().default("other"),
    /** Whose file this is (personal documents). null = company document. */
    employeeId: text("employee_id").references(() => employees.id, { onDelete: "cascade" }),
    uploadedBy: text("uploaded_by").notNull(),
    /** Uploaded file: stored in `document_chunks`. Generated document: `body` holds the text. */
    fileName: text("file_name"),
    mime: text("mime"),
    size: integer("size").notNull().default(0),
    chunks: integer("chunks").notNull().default(0),
    body: text("body"),
    sha256: text("sha256").notNull(),
    /** Company documents: who can see them. */
    audience: text("audience", { enum: ["everyone", "people_team", "employee"] })
      .notNull()
      .default("everyone"),
    requiresAck: integer("requires_ack", { mode: "boolean" }).notNull().default(false),
    /** Has salary figures (offer or increment letters): follows the pay visibility rule. */
    containsPay: integer("contains_pay", { mode: "boolean" }).notNull().default(false),
    /** Passports, visas, permits, licences, certificates: the day it stops being valid (YYYY-MM-DD). */
    expiresOn: text("expires_on"),
    createdAt: createdAt(),
  },
  (t) => [index("documents_employee_idx").on(t.employeeId), index("documents_expires_idx").on(t.expiresOn)],
);

export const documentChunks = sqliteTable(
  "document_chunks",
  {
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    data: text("data").notNull(), // base64
  },
  (t) => [uniqueIndex("document_chunks_idx").on(t.documentId, t.idx)],
);

export const documentTemplates = sqliteTable("document_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", { enum: DOCUMENT_KINDS }).notNull().default("contract"),
  body: text("body").notNull(), // text with {{merge.fields}}
  version: version(),
  createdAt: createdAt(),
});

export const signatureRequests = sqliteTable(
  "signature_requests",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    signerId: text("signer_id")
      .notNull()
      .references(() => employees.id),
    requestedBy: text("requested_by").notNull(),
    status: text("status", { enum: ["pending", "signed", "declined"] })
      .notNull()
      .default("pending"),
    message: text("message"),
    signedName: text("signed_name"),
    signature: text("signature"), // SVG path data of the drawn signature
    signedAt: text("signed_at"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    documentHash: text("document_hash"), // SHA-256 of the document at the moment of signing
    declineReason: text("decline_reason"),
    createdAt: createdAt(),
  },
  (t) => [index("signature_signer_idx").on(t.signerId)],
);

export const acknowledgements = sqliteTable(
  "acknowledgements",
  {
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    documentHash: text("document_hash").notNull(),
    at: text("at").notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("ack_once_idx").on(t.documentId, t.employeeId)],
);

/* ---------------- Knowledge, notifications, audit ---------------- */

export const policies = sqliteTable("policies", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  version: version(),
});

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    /** English text, used as the translation key. */
    title: text("title").notNull(),
    /** JSON values for {placeholders} in the title. */
    vars: text("vars"),
    href: text("href"),
    readAt: text("read_at"),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_emp_idx").on(t.employeeId)],
);

export const auditLog = sqliteTable("audit_log", {
  id: text("id").primaryKey(),
  actorId: text("actor_id").notNull(),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id").notNull(),
  detail: text("detail"),
  createdAt: createdAt(),
});

/** One question asked of the assistant. Used for rate limits and the admin's "what people ask" report; answers are not stored. */
export const assistantLog = sqliteTable(
  "assistant_log",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id").notNull(),
    role: text("role").notNull(),
    page: text("page"),
    question: text("question").notNull(),
    /** "ai" | "rules" | "sensitive" | "guide" */
    source: text("source").notNull(),
    /** False when the assistant had nothing to go on. */
    answered: integer("answered", { mode: "boolean" }).notNull().default(true),
    /** 1 helpful, -1 not helpful. */
    rating: integer("rating"),
    createdAt: createdAt(),
  },
  (t) => [index("assistant_log_emp_idx").on(t.employeeId, t.createdAt)],
);

/* ---------------- Self-service, email, integrations ---------------- */

/** A person asking to change their own details; the People team approves. */
export const profileChanges = sqliteTable(
  "profile_changes",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    /** JSON of field -> new value. */
    changes: text("changes").notNull(),
    status: text("status", { enum: ["pending", "approved", "rejected"] })
      .notNull()
      .default("pending"),
    approverId: text("approver_id"),
    decidedAt: text("decided_at"),
    createdAt: createdAt(),
  },
  (t) => [index("profile_changes_status_idx").on(t.status)],
);

/** Every email HR+ sends (or would send, before a provider is set up). */
export const emailOutbox = sqliteTable(
  "email_outbox",
  {
    id: text("id").primaryKey(),
    to: text("to").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    kind: text("kind").notNull(),
    /** queued, sent, failed, or logged (no provider configured). */
    status: text("status").notNull().default("queued"),
    error: text("error"),
    sentAt: text("sent_at"),
    createdAt: createdAt(),
  },
  (t) => [index("email_outbox_created_idx").on(t.createdAt)],
);

/** Keys for the HR+ API. Only a hash is stored. */
export const apiKeys = sqliteTable("api_keys", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  hash: text("hash").notNull(),
  createdBy: text("created_by").notNull(),
  lastUsedAt: text("last_used_at"),
  revokedAt: text("revoked_at"),
  createdAt: createdAt(),
});

/** Where HR+ posts events: Slack, Microsoft Teams or any HTTPS endpoint. */
export const webhooks = sqliteTable("webhooks", {
  id: text("id").primaryKey(),
  kind: text("kind", { enum: ["slack", "teams", "generic"] }).notNull(),
  url: text("url").notNull(),
  /** JSON array of event names; empty = all. */
  events: text("events").notNull().default("[]"),
  secret: text("secret").notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  lastStatus: text("last_status"),
  createdAt: createdAt(),
});

/* ---------------- Push, payroll extras ---------------- */

/** A browser or phone that gets push notifications for one person. */
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("push_endpoint_idx").on(t.endpoint), index("push_emp_idx").on(t.employeeId)],
);

/** One-off pay items for a month: bonus, arrears, allowances, or deductions. */
export const payrollAdjustments = sqliteTable(
  "payroll_adjustments",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    month: text("month").notNull(), // YYYY-MM
    kind: text("kind", { enum: ["bonus", "arrears", "allowance", "encashment", "gratuity", "deduction"] }).notNull(),
    label: text("label").notNull(),
    amount: real("amount").notNull(),
    currency: text("currency").notNull(),
    taxable: integer("taxable", { mode: "boolean" }).notNull().default(true),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("adjustments_month_idx").on(t.month)],
);

/** Loans and salary advances, recovered in monthly instalments through payroll. */
export const loans = sqliteTable("loans", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["loan", "advance"] }).notNull(),
  principal: real("principal").notNull(),
  currency: text("currency").notNull(),
  instalment: real("instalment").notNull(),
  startMonth: text("start_month").notNull(),
  status: text("status", { enum: ["active", "closed"] })
    .notNull()
    .default("active"),
  note: text("note"),
  createdBy: text("created_by").notNull(),
  createdAt: createdAt(),
});

/** Salary history: every change to someone's pay, with when it took effect. */
export const salaryRevisions = sqliteTable(
  "salary_revisions",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    effectiveFrom: text("effective_from").notNull(),
    annualPay: real("annual_pay").notNull(),
    previousPay: real("previous_pay"),
    currency: text("currency").notNull(),
    reason: text("reason"),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("salary_revisions_emp_idx").on(t.employeeId)],
);

/* ---------------- Compensation: bands, raises, review cycles ---------------- */

/** A salary range for a level in one country. Mid is the market rate; compa-ratio = pay / mid. */
export const payBands = sqliteTable("pay_bands", {
  id: text("id").primaryKey(),
  name: text("name").notNull(), // e.g. "Engineer II"
  level: text("level").notNull(), // e.g. "L3"
  country: text("country").notNull(),
  currency: text("currency").notNull(),
  min: real("min").notNull(),
  mid: real("mid").notNull(),
  max: real("max").notNull(),
  createdAt: createdAt(),
});

export const PAY_CHANGE_KINDS = ["merit", "promotion", "adjustment", "market"] as const;
export type PayStep = "skip" | "people" | "admin";

/**
 * A proposed raise or promotion. Approval route is fixed when it's proposed:
 * the manager's manager, then HR with compensation access, then an admin when
 * it's above 15% or the person's pay is confidential.
 */
export const payChanges = sqliteTable(
  "pay_changes",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: PAY_CHANGE_KINDS }).notNull().default("merit"),
    currentPay: real("current_pay").notNull(),
    proposedPay: real("proposed_pay").notNull(),
    currency: text("currency").notNull(),
    pct: real("pct").notNull(),
    effectiveFrom: text("effective_from").notNull(),
    newTitle: text("new_title"),
    newBandId: text("new_band_id"),
    reason: text("reason").notNull(),
    /** JSON array of PayStep still to go, in order; empty when fully approved. */
    route: text("route").notNull().default("[]"),
    status: text("status", { enum: ["pending", "approved", "rejected", "cancelled"] })
      .notNull()
      .default("pending"),
    proposedBy: text("proposed_by").notNull(),
    lastApproverId: text("last_approver_id"),
    /** JSON: [{by, step, at, note}] */
    trail: text("trail").notNull().default("[]"),
    decisionNote: text("decision_note"),
    decidedAt: text("decided_at"),
    cycleId: text("cycle_id"),
    letterId: text("letter_id"),
    /** When the new pay was written to the salary; approved changes wait for their effective date. */
    appliedAt: text("applied_at"),
    createdAt: createdAt(),
  },
  (t) => [index("pay_changes_emp_idx").on(t.employeeId), index("pay_changes_status_idx").on(t.status)],
);

/** A company-wide merit review for one country: budget, guideline, manager proposals, one release date. */
export const compCycles = sqliteTable("comp_cycles", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  country: text("country").notNull(),
  currency: text("currency").notNull(),
  budgetPct: real("budget_pct").notNull(),
  effectiveFrom: text("effective_from").notNull(),
  /** Rating x compa-ratio zone guideline, JSON [[below, at, above] x 5 ratings]. */
  matrix: text("matrix").notNull(),
  /** Which review cycle's ratings to use, e.g. "2026 H2". */
  reviewCycle: text("review_cycle"),
  status: text("status", { enum: ["draft", "open", "released"] })
    .notNull()
    .default("draft"),
  createdBy: text("created_by").notNull(),
  releasedAt: text("released_at"),
  createdAt: createdAt(),
});

export const cycleEntries = sqliteTable(
  "cycle_entries",
  {
    id: text("id").primaryKey(),
    cycleId: text("cycle_id")
      .notNull()
      .references(() => compCycles.id, { onDelete: "cascade" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    proposedPct: real("proposed_pct"),
    note: text("note"),
    proposedBy: text("proposed_by"),
    updatedAt: text("updated_at").notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("cycle_entries_unique").on(t.cycleId, t.employeeId)],
);

/* ---------------- Self-service HR letters ---------------- */

export const LETTER_KINDS = ["employment", "salary", "experience", "address", "visa", "noc"] as const;
export type LetterKind = (typeof LETTER_KINDS)[number];

/** An employee asks for a letter; ones without pay or judgement are issued instantly, the rest by HR. */
export const letterRequests = sqliteTable(
  "letter_requests",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: LETTER_KINDS }).notNull(),
    addressedTo: text("addressed_to"),
    purpose: text("purpose").notNull(),
    status: text("status", { enum: ["pending", "issued", "rejected", "cancelled"] })
      .notNull()
      .default("pending"),
    documentId: text("document_id"),
    decidedBy: text("decided_by"),
    note: text("note"),
    decidedAt: text("decided_at"),
    createdAt: createdAt(),
  },
  (t) => [index("letter_requests_emp_idx").on(t.employeeId), index("letter_requests_status_idx").on(t.status)],
);

/* ---------------- Timesheets ---------------- */

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull(),
  client: text("client"),
  billable: integer("billable", { mode: "boolean" }).notNull().default(true),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  ownerId: text("owner_id"),
  hue: integer("hue").notNull().default(210),
  createdAt: createdAt(),
});

/** One person's week (weekStart = first day of the org's week). */
export const timesheets = sqliteTable(
  "timesheets",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    weekStart: text("week_start").notNull(),
    status: text("status", { enum: ["draft", "submitted", "approved", "rejected"] })
      .notNull()
      .default("draft"),
    submittedAt: text("submitted_at"),
    decidedBy: text("decided_by"),
    decidedAt: text("decided_at"),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("timesheets_emp_week").on(t.employeeId, t.weekStart), index("timesheets_status_idx").on(t.status)],
);

export const timeEntries = sqliteTable(
  "time_entries",
  {
    id: text("id").primaryKey(),
    timesheetId: text("timesheet_id")
      .notNull()
      .references(() => timesheets.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    minutes: integer("minutes").notNull(),
    note: text("note"),
  },
  (t) => [uniqueIndex("time_entries_cell").on(t.timesheetId, t.projectId, t.date), index("time_entries_project_idx").on(t.projectId, t.date)],
);

/* ---------------- Learning ---------------- */

export const courses = sqliteTable("courses", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  url: text("url"),
  minutes: integer("minutes").notNull().default(30),
  mandatory: integer("mandatory", { mode: "boolean" }).notNull().default(false),
  /** Audience JSON, same shape as feed audiences. */
  audience: text("audience").notNull().default('{"all":true}'),
  /** Days after assignment it is due. */
  dueDays: integer("due_days").notNull().default(30),
  /** Assign automatically to people who join later and match the audience. */
  autoAssign: integer("auto_assign", { mode: "boolean" }).notNull().default(true),
  /** Re-take every N months (0 = once). */
  renewMonths: integer("renew_months").notNull().default(0),
  createdBy: text("created_by").notNull(),
  archived: integer("archived", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
});

export const courseAssignments = sqliteTable(
  "course_assignments",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    assignedAt: text("assigned_at").notNull().$defaultFn(now),
    dueOn: text("due_on").notNull(),
    startedAt: text("started_at"),
    completedAt: text("completed_at"),
    reflection: text("reflection"),
  },
  (t) => [uniqueIndex("course_assignments_unique").on(t.courseId, t.employeeId), index("course_assignments_emp_idx").on(t.employeeId)],
);

/** Recently deleted rows, kept for a few minutes so the person who deleted them can press Undo. */
export const trash = sqliteTable("trash", {
  id: text("id").primaryKey(),
  actorId: text("actor_id").notNull(),
  /** JSON: [{ table, rows }] in the order they were deleted (parents first). */
  payload: text("payload").notNull(),
  expiresAt: text("expires_at").notNull(),
});
