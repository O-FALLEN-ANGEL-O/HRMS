/** What changed in HR+, newest first. Written for customers: what they can now do, not how it was built. */
export const CHANGELOG: { date: string; title: string; items: string[] }[] = [
  {
    date: "2026-12-24",
    title: "Plans, help centre and status page",
    items: [
      "Free for up to 10 people; Growth with a 30-day trial, paid through Razorpay with GST invoices",
      "Help centre with short how-to articles, also used by Pip",
      "Status page and a contact form that reaches a person",
      "Feature pages for every part of HR+",
    ],
  },
  {
    date: "2026-12-23",
    title: "Stronger on bad networks, faster payroll maths",
    items: [
      "Forms keep what you typed if the connection drops or you're signed out, and say so",
      "Payroll, CSV exports and working-day counts now run in a Rust engine",
      "Two-step sign-in codes can't be used twice",
      "Smoother approvals, theme switching and phone navigation",
    ],
  },
  {
    date: "2026-12-21",
    title: "Passport and visa expiry reminders",
    items: [
      "Valid-until dates on identity documents, with reminders 60, 30 and 7 days before",
      "Search and older pages in HR's document list",
      "Who's away calendar opens any month",
    ],
  },
  {
    date: "2026-12-19",
    title: "Security pass, timesheets, learning and letters",
    items: [
      "Timesheets against projects, learning with required training, and self-service HR letters",
      "75 attack scenarios tested and passing on every release",
      "Instant page skeletons while pages load",
    ],
  },
  {
    date: "2026-12-15",
    title: "Pay reviews, company feed and attendance calendar",
    items: [
      "Raises, promotions, pay bands and merit cycles with fairness checks",
      "Targeted announcements with read receipts, polls and kudos",
      "Colour-coded attendance month for each person and team",
      "Pay privacy: who can see salaries, set per company",
    ],
  },
  {
    date: "2026-12-12",
    title: "Many companies, many countries",
    items: [
      "Any company can sign up and set offices in different countries",
      "Payroll for India, US, UK, UAE and Singapore",
      "Pip, the HR assistant",
      "Real-time updates and push notifications",
    ],
  },
];
