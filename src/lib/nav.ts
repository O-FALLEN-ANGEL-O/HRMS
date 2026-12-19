import type { Role } from "@/db/schema";

export type NavItem = { href: string; label: string; icon: string; group: string; show?: (u: NavUser) => boolean; badge?: "approvals" | "documents" | "feed" };
export type NavUser = {
  role: Role;
  reportCount: number;
  flags: { shifts?: boolean; documents?: boolean; timesheets?: boolean; learning?: boolean };
  setupDone: boolean;
};

const people = (u: NavUser) => u.role === "admin" || u.role === "hr";

export const NAV: NavItem[] = [
  { href: "/setup", label: "Finish setup", icon: "rocket", group: "Workday", show: (u) => u.role === "admin" && !u.setupDone },
  { href: "/home", label: "Home", icon: "home", group: "Workday" },
  { href: "/approvals", label: "Approvals", icon: "inbox", group: "Workday", show: (u) => people(u) || u.reportCount > 0, badge: "approvals" },
  { href: "/attendance", label: "Attendance", icon: "clock", group: "Workday" },
  { href: "/shifts", label: "Shifts", icon: "calendarClock", group: "Workday", show: (u) => !!u.flags.shifts },
  { href: "/time-off", label: "Time off", icon: "palm", group: "Workday" },
  { href: "/expenses", label: "Expenses", icon: "receipt", group: "Workday" },
  { href: "/timesheets", label: "Timesheets", icon: "timer", group: "Workday", show: (u) => u.flags.timesheets !== false },

  { href: "/people", label: "People", icon: "users", group: "Company" },
  { href: "/people/org", label: "Org chart", icon: "network", group: "Company" },
  { href: "/feed", label: "Feed", icon: "megaphone", group: "Company", badge: "feed" },
  { href: "/documents", label: "Documents", icon: "fileSignature", group: "Company", show: (u) => u.flags.documents !== false, badge: "documents" },
  { href: "/letters", label: "Letters", icon: "scroll", group: "Company" },
  { href: "/lifecycle", label: "Joiners & leavers", icon: "door", group: "Company", show: (u) => people(u) || u.role === "manager" },

  { href: "/recruitment", label: "Recruitment", icon: "briefcase", group: "Talent", show: (u) => people(u) || u.role === "recruiter" || u.role === "manager" },
  { href: "/performance", label: "Goals & reviews", icon: "target", group: "Talent" },
  { href: "/learning", label: "Learning", icon: "graduation", group: "Talent", show: (u) => u.flags.learning !== false },

  { href: "/payroll", label: "Payroll", icon: "wallet", group: "Money & things" },
  { href: "/pay", label: "Compensation", icon: "trending", group: "Money & things" },
  { href: "/assets", label: "Assets", icon: "laptop", group: "Money & things" },

  { href: "/helpdesk", label: "Helpdesk", icon: "lifebuoy", group: "Help" },
  { href: "/assistant", label: "HR assistant", icon: "bot", group: "Help" },
  { href: "/surveys", label: "Surveys", icon: "pulse", group: "Help" },

  { href: "/analytics", label: "Analytics", icon: "chart", group: "Insights", show: (u) => people(u) || u.role === "manager" },
  { href: "/settings", label: "Settings", icon: "settings", group: "Insights", show: people },
];

export function navFor(u: NavUser) {
  return NAV.filter((i) => !i.show || i.show(u));
}
