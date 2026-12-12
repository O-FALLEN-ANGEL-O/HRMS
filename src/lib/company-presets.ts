/**
 * Starting points for a new company: leave types and public holidays per
 * country, and departments per industry. Everything is editable afterwards.
 * Holiday lists for lunar calendars (Eid, Diwali, Chinese New Year…) follow
 * announced or expected dates and should be checked against the official list.
 */

export type LeavePreset = { code: string; name: string; annualQuota: number; paid: boolean; hue: number };

const UNPAID: LeavePreset = { code: "UL", name: "Unpaid leave", annualQuota: 0, paid: false, hue: 0 };

export const LEAVE_PRESETS: Record<string, LeavePreset[]> = {
  IN: [
    { code: "CL", name: "Casual leave", annualQuota: 12, paid: true, hue: 205 },
    { code: "SL", name: "Sick leave", annualQuota: 10, paid: true, hue: 160 },
    { code: "EL", name: "Earned leave", annualQuota: 18, paid: true, hue: 38 },
    { ...UNPAID, code: "LOP", name: "Unpaid leave (LOP)" },
  ],
  US: [
    { code: "PTO", name: "Paid time off", annualQuota: 15, paid: true, hue: 205 },
    { code: "SICK", name: "Sick leave", annualQuota: 5, paid: true, hue: 160 },
    UNPAID,
  ],
  GB: [
    { code: "AL", name: "Annual leave", annualQuota: 25, paid: true, hue: 205 },
    { code: "SICK", name: "Sick leave", annualQuota: 10, paid: true, hue: 160 },
    UNPAID,
  ],
  AE: [
    { code: "AL", name: "Annual leave", annualQuota: 22, paid: true, hue: 205 },
    { code: "SICK", name: "Sick leave (full pay)", annualQuota: 15, paid: true, hue: 160 },
    UNPAID,
  ],
  SG: [
    { code: "AL", name: "Annual leave", annualQuota: 14, paid: true, hue: 205 },
    { code: "MC", name: "Medical leave", annualQuota: 14, paid: true, hue: 160 },
    { code: "CCL", name: "Childcare leave", annualQuota: 6, paid: true, hue: 300 },
    UNPAID,
  ],
};

export const GENERIC_LEAVE: LeavePreset[] = [
  { code: "AL", name: "Annual leave", annualQuota: 20, paid: true, hue: 205 },
  { code: "SICK", name: "Sick leave", annualQuota: 10, paid: true, hue: 160 },
  UNPAID,
];

export const leavePreset = (country: string) => LEAVE_PRESETS[country] ?? GENERIC_LEAVE;

type H = [date: string, name: string, optional?: boolean];

export const HOLIDAY_PRESETS: Record<string, H[]> = {
  IN: [
    ["2026-01-01", "New Year's Day", true],
    ["2026-01-14", "Makara Sankranti"],
    ["2026-01-26", "Republic Day"],
    ["2026-03-19", "Ugadi"],
    ["2026-05-01", "May Day"],
    ["2026-08-15", "Independence Day"],
    ["2026-09-14", "Ganesha Chaturthi"],
    ["2026-10-02", "Gandhi Jayanti"],
    ["2026-10-20", "Vijayadashami"],
    ["2026-11-01", "Kannada Rajyotsava"],
    ["2026-11-09", "Deepavali"],
    ["2026-12-25", "Christmas"],
    ["2027-01-01", "New Year's Day", true],
    ["2027-01-15", "Makara Sankranti"],
    ["2027-01-26", "Republic Day"],
    ["2027-03-08", "Ugadi"],
  ],
  US: [
    ["2026-01-01", "New Year's Day"],
    ["2026-01-19", "Martin Luther King Jr. Day"],
    ["2026-02-16", "Presidents' Day"],
    ["2026-05-25", "Memorial Day"],
    ["2026-06-19", "Juneteenth"],
    ["2026-07-03", "Independence Day (observed)"],
    ["2026-09-07", "Labor Day"],
    ["2026-10-12", "Columbus Day", true],
    ["2026-11-11", "Veterans Day", true],
    ["2026-11-26", "Thanksgiving Day"],
    ["2026-11-27", "Day after Thanksgiving", true],
    ["2026-12-25", "Christmas Day"],
    ["2027-01-01", "New Year's Day"],
    ["2027-01-18", "Martin Luther King Jr. Day"],
    ["2027-02-15", "Presidents' Day"],
  ],
  GB: [
    ["2026-01-01", "New Year's Day"],
    ["2026-04-03", "Good Friday"],
    ["2026-04-06", "Easter Monday"],
    ["2026-05-04", "Early May bank holiday"],
    ["2026-05-25", "Spring bank holiday"],
    ["2026-08-31", "Summer bank holiday"],
    ["2026-12-25", "Christmas Day"],
    ["2026-12-28", "Boxing Day (substitute day)"],
    ["2027-01-01", "New Year's Day"],
    ["2027-03-26", "Good Friday"],
    ["2027-03-29", "Easter Monday"],
  ],
  AE: [
    ["2026-01-01", "New Year's Day"],
    ["2026-03-20", "Eid al-Fitr"],
    ["2026-03-21", "Eid al-Fitr holiday"],
    ["2026-03-22", "Eid al-Fitr holiday"],
    ["2026-05-26", "Arafat Day"],
    ["2026-05-27", "Eid al-Adha"],
    ["2026-05-28", "Eid al-Adha holiday"],
    ["2026-06-16", "Islamic New Year"],
    ["2026-08-25", "Prophet Muhammad's Birthday"],
    ["2026-12-01", "Commemoration Day"],
    ["2026-12-02", "National Day"],
    ["2026-12-03", "National Day holiday"],
    ["2027-01-01", "New Year's Day"],
  ],
  SG: [
    ["2026-01-01", "New Year's Day"],
    ["2026-02-17", "Chinese New Year"],
    ["2026-02-18", "Chinese New Year (second day)"],
    ["2026-03-21", "Hari Raya Puasa"],
    ["2026-04-03", "Good Friday"],
    ["2026-05-01", "Labour Day"],
    ["2026-05-27", "Hari Raya Haji"],
    ["2026-06-01", "Vesak Day (observed)"],
    ["2026-08-10", "National Day (observed)"],
    ["2026-11-09", "Deepavali (observed)"],
    ["2026-12-25", "Christmas Day"],
    ["2027-01-01", "New Year's Day"],
    ["2027-02-06", "Chinese New Year"],
  ],
};

export const holidayPreset = (country: string): H[] => HOLIDAY_PRESETS[country] ?? [];

export const INDUSTRIES = {
  technology: {
    label: "Technology & software",
    departments: ["Engineering", "Product & Design", "Sales", "Customer Success", "People", "Finance & Operations"],
    shifts: false,
  },
  retail: {
    label: "Retail & e-commerce",
    departments: ["Store Operations", "Merchandising", "Warehouse & Logistics", "Customer Service", "People", "Finance"],
    shifts: true,
  },
  manufacturing: { label: "Manufacturing", departments: ["Production", "Quality", "Maintenance", "Supply Chain", "People", "Finance"], shifts: true },
  healthcare: { label: "Healthcare", departments: ["Nursing", "Clinical", "Front Desk", "Pharmacy", "People", "Finance & Admin"], shifts: true },
  hospitality: { label: "Hospitality & restaurants", departments: ["Front of House", "Kitchen", "Housekeeping", "Events", "People", "Finance"], shifts: true },
  education: { label: "Education", departments: ["Teaching", "Administration", "Admissions", "Student Services", "People", "Finance"], shifts: false },
  services: {
    label: "Professional services",
    departments: ["Consulting", "Delivery", "Business Development", "People", "Finance & Operations"],
    shifts: false,
  },
  finance: {
    label: "Banking & finance",
    departments: ["Operations", "Risk & Compliance", "Relationship Management", "Technology", "People", "Finance"],
    shifts: false,
  },
  logistics: { label: "Logistics & transport", departments: ["Fleet", "Warehouse", "Dispatch", "Customer Service", "People", "Finance"], shifts: true },
  construction: {
    label: "Construction & real estate",
    departments: ["Site Operations", "Engineering", "Procurement", "Safety", "People", "Finance"],
    shifts: true,
  },
  nonprofit: { label: "Non-profit", departments: ["Programmes", "Fundraising", "Communications", "Volunteers", "People", "Finance"], shifts: false },
  other: { label: "Something else", departments: ["Operations", "Sales", "People", "Finance"], shifts: false },
} as const;

export type Industry = keyof typeof INDUSTRIES;

export const COMPANY_SIZES = ["1-10", "11-50", "51-200", "201-1000", "1000+"] as const;

/** Default shift templates for shift-based industries. */
export const SHIFT_PRESETS = [
  { name: "Morning", code: "M", start: "06:00", end: "14:00", breakMinutes: 30, hue: 38 },
  { name: "General", code: "G", start: "09:00", end: "18:00", breakMinutes: 60, hue: 210 },
  { name: "Evening", code: "E", start: "14:00", end: "22:00", breakMinutes: 30, hue: 280 },
  { name: "Night", code: "N", start: "22:00", end: "06:00", breakMinutes: 30, hue: 245 },
];

export const ONBOARDING_TASKS: [title: string, owner: "hr" | "admin" | "manager" | "employee", dueOffset: number][] = [
  ["Send welcome email and first-day plan", "hr", -5],
  ["Collect identity, tax and bank documents", "hr", -3],
  ["Prepare equipment and accounts", "admin", -1],
  ["Assign an onboarding buddy", "manager", 0],
  ["Add to payroll", "hr", 2],
  ["30-minute 1:1 with manager", "manager", 1],
  ["Set first-quarter goals", "manager", 14],
  ["Complete safety and conduct training", "employee", 7],
];

export const OFFBOARDING_TASKS: [title: string, owner: "hr" | "admin" | "manager" | "employee", dueOffset: number][] = [
  ["Accept resignation and confirm last working day", "hr", -20],
  ["Knowledge transfer plan", "manager", -5],
  ["Exit interview", "hr", -2],
  ["Revoke system access", "admin", 0],
  ["Collect equipment and ID card", "admin", 0],
  ["Final settlement", "hr", 30],
];

export const DEFAULT_POLICIES = (company: string) => [
  {
    title: "Leave policy",
    body: `Leave entitlements at ${company} depend on your country and are shown under Time off. Leave is credited on 1 January. Apply at least 3 working days ahead for planned leave; sick leave can be applied on the day. Your manager approves leave; the People team can approve if your manager is away. Unpaid leave is deducted from salary for each day taken.`,
  },
  {
    title: "Attendance and working hours",
    body: "Clock in and out from HR+ each working day, or follow your published shift roster. If you forget to clock in or out, raise a correction within 7 days; your manager approves it. Overtime is any time worked beyond your scheduled shift and must be agreed with your manager in advance.",
  },
  {
    title: "Expenses",
    body: "Submit expenses within 30 days with a short description and the currency you paid in. Your manager approves; Finance reimburses approved claims with the next payroll run.",
  },
  {
    title: "Code of conduct",
    body: `Everyone at ${company} is expected to treat colleagues, customers and partners with respect, avoid conflicts of interest, protect confidential information, and report concerns to the People team. Harassment and discrimination of any kind are not tolerated.`,
  },
];
