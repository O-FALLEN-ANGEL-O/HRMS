/**
 * Legal pages. Plain language, kept in one place so they stay consistent.
 * Update OPERATOR and the effective date when anything changes.
 */

export const OPERATOR = {
  product: "HR+",
  name: "Prajwal DL",
  place: "Mangaluru, Karnataka, India",
  site: "https://praxel.space/",
  contactUrl: "https://praxel.space/",
  email: "contact@praxel.space",
  appUrl: "https://hr.praxel.space",
};

export const EFFECTIVE = "2026-12-30";

export type LegalSection = { heading: string; body: string[] };
export type LegalDoc = { slug: string; title: string; summary: string; sections: LegalSection[] };

const contact = `Email ${OPERATOR.email} or use ${OPERATOR.contactUrl}.`;

export const TERMS: LegalDoc = {
  slug: "terms",
  title: "Terms of service",
  summary:
    "The rules for using HR+. Short version: use it lawfully, keep your account safe, check payroll figures before paying anyone, and you own your data.",
  sections: [
    {
      heading: "Who we are",
      body: [
        `${OPERATOR.product} is run by ${OPERATOR.name}, ${OPERATOR.place} ("we", "us"). By creating a company or signing in you agree to these terms. If you sign up on behalf of a company, you confirm you may accept them for it.`,
      ],
    },
    {
      heading: "Plans, payment and cancelling",
      body: [
        "Free covers every feature for up to 10 active people. Growth costs ₹99 per active person a month plus GST in India, or US$2 elsewhere; yearly billing charges 10 months for 12. Active people are those not marked as exited. Prices on the pricing page are the ones that apply; we'll give admins at least 30 days' notice of any change.",
        "New companies get Growth free for 30 days, and companies that joined before paid plans began keep it free until 28 February 2027. After a trial, a company with more than 10 active people keeps all its data and features but can't add people until it upgrades.",
        "Growth is paid through Razorpay, which handles your payment details; we never see card or bank numbers. A subscription renews automatically each month or year until an admin cancels it in Settings → Plan & billing. Cancelling stops the next renewal; Growth stays on until the end of the period you paid for. Seats follow your active headcount at each renewal (never below 11) and are never changed mid-period.",
        "If HR+ doesn't work for you within 30 days of your first payment, email us and we'll refund that payment in full. Otherwise payments aren't refunded, but you can cancel at any time and export your data whenever you like. The refund policy has the details. Indian companies receive a GST invoice for each payment.",
      ],
    },
    {
      heading: "Your account",
      body: [
        "Keep passwords private and tell your admin straight away if you think someone else has access. Admins decide who can use their company's HR+ and what role each person has.",
        "Don't try to access another company's data, probe or overload the service, upload malware, or use HR+ to break the law, including employment, privacy and anti-discrimination law.",
      ],
    },
    {
      heading: "Your data",
      body: [
        "Your company owns everything it puts into HR+. We process it only to run the service for you, as described in the privacy policy. Admins can export all of it, or delete the company, from Settings at any time.",
      ],
    },
    {
      heading: "Payroll, tax and legal figures",
      body: [
        "Payroll rules, tax brackets, leave entitlements and holidays are starting presets based on public information. Laws change and every company's situation differs. You are responsible for checking calculations and policies with a qualified adviser before paying people or relying on them. HR+ does not give legal, tax or financial advice.",
      ],
    },
    {
      heading: "The assistant",
      body: [
        "Pip, the HR+ assistant, answers from your company's own records and policies using an AI model. It can be wrong. Treat answers as guidance and check anything important with your HR team.",
      ],
    },
    {
      heading: "Availability and liability",
      body: [
        "We work to keep HR+ available and secure but provide it as-is, without guarantees of uptime or fitness for a particular purpose. To the extent the law allows, we aren't liable for indirect or consequential losses, and our total liability is limited to the amount you paid us in the 12 months before a claim.",
      ],
    },
    {
      heading: "Changes and ending",
      body: [
        "We may update these terms; we'll show the new date here and tell admins about material changes in advance. You can stop using HR+ and delete your company at any time. We may suspend accounts that break these terms.",
        `These terms are governed by the laws of India, and the courts of Karnataka have jurisdiction. ${contact}`,
      ],
    },
  ],
};

export const PRIVACY: LegalDoc = {
  slug: "privacy",
  title: "Privacy policy",
  summary: "What we collect, why, who else touches it, how long we keep it, and how to get a copy or have it deleted.",
  sections: [
    {
      heading: "Roles",
      body: [
        `Each company using HR+ decides what employee data to store and why, so the company is the data controller (data fiduciary under India's Digital Personal Data Protection Act 2023). ${OPERATOR.name} processes that data on the company's behalf as a processor. For the details of people who sign up or visit our public pages, we are the controller.`,
        "If you work for a company that uses HR+, questions about your records should go to your employer first; they control them.",
      ],
    },
    {
      heading: "What we hold",
      body: [
        "Account details: name, work email, role, office, a password hash (never the password itself).",
        "HR records your company adds: job, manager, salary and payslips, leave, attendance and optional clock-in location, expenses, documents and signatures, shifts, goals and reviews, helpdesk tickets.",
        "Pay (salary, raises, payslips, loans and letters that mention pay) is visible only to you, the managers above you as your company sets it, HR people your company gave compensation access, and admins. Your company can mark some people's pay as confidential to admins only. Opening someone else's pay is logged.",
        "Clock-in checks your company may switch on: your location at clock-in, compared with your office's area, and a small selfie photo. Your location is read only when you press Clock in. Selfies are visible only to you, your manager and the People team, and are not used for face recognition.",
        "Timesheets: the hours you log per project and day, visible to you, your manager, project owners (totals only) and HR.",
        "Learning: which courses you were given, when you started and finished them. Your manager and HR see completion of required courses; the optional note you write when finishing is visible to HR only.",
        "Letters: letters you ask for are generated from your record and saved to your documents; a salary certificate follows the same pay visibility rules as your payslips.",
        "Company feed: posts, photos, comments, reactions, poll votes and wishes you share are visible to the audience the author picked. For announcements and heads-ups we record when each recipient opened or acknowledged it, and the author and HR can see that.",
        "Push notifications, if you turn them on: your browser's push address and keys, so we can deliver alerts. Turning them off on My account deletes them.",
        "Questions asked to the assistant, kept for 30 days to improve answers; sensitive ones (harassment, health, resignation) are counted but their words are not stored.",
        "Security data: sign-in attempts and an IP address, kept for 24 hours to stop password guessing; an audit log of important actions inside your company.",
        "Anonymous page-load statistics from Cloudflare Web Analytics, which sets no cookies and builds no profile of you. We don't use advertising trackers and we don't sell or share data for marketing.",
      ],
    },
    {
      heading: "Why (lawful basis)",
      body: [
        "To provide the service under our contract with your company; for security and fraud prevention under legitimate interests; and to meet legal obligations. Your employer's own basis for processing employee data is set out in their HR privacy notice.",
      ],
    },
    {
      heading: "Who else processes it",
      body: [
        "Cloudflare, Inc. hosts HR+ (Workers, Durable Objects, D1) and runs the assistant's AI model (Workers AI). Data is encrypted in transit and at rest. Cloudflare may process data in data centres outside your country under its data processing addendum and standard contractual clauses.",
        "Cloudflare Turnstile checks that a person, not a bot, is using the sign-up and contact forms. It runs in your browser on those two pages only, looks at signals such as browser behaviour and your IP address, sets no advertising cookies, and isn't used to track you elsewhere. Its result is checked by us and then discarded.",
        "Your browser's push service (for example Google, Mozilla or Apple) carries push notifications you turn on. Messages are end-to-end encrypted, so the push service can't read them.",
        "Razorpay Software Private Limited processes Growth plan payments. You pay on Razorpay's own page, so card, UPI and bank details go to Razorpay, not to us; we receive the subscription status and invoices.",
        "Resend, Inc. delivers HR+ emails (invites, password resets and alerts) once a company's email is switched on; it receives the recipient's address and the message.",
        "Slack, Microsoft Teams or other endpoints receive event summaries only if a company admin connects them in Settings; that company is responsible for those destinations.",
        "No other company receives your data. We'll update this list and tell admins before adding a new processor.",
      ],
    },
    {
      heading: "How long we keep it",
      body: [
        "Company data: until an admin deletes a record or the whole company. Deleting a company removes its data immediately from the live database; encrypted platform backups expire within 30 days.",
        'Sessions: 14 days, or until the browser closes if "Remember me" is off. Sign-in attempts: 24 hours. Assistant questions: 30 days.',
      ],
    },
    {
      heading: "Your rights",
      body: [
        "Anyone can download the data HR+ holds about them from the account menu (Download my data). Admins can export the whole company from Settings. To correct or delete your records, ask your company's admin; to delete a whole company, its admin can do it from Settings.",
        "Depending on where you live (for example under GDPR, UK GDPR or the DPDP Act) you may also object to processing, ask for restriction, withdraw consent and complain to your data protection authority or the Data Protection Board of India.",
      ],
    },
    {
      heading: "Security and breaches",
      body: [
        "Each company's data lives in its own isolated database. See our security page for the measures we use. If a breach affects personal data, we'll tell affected company admins without undue delay and within 72 hours of becoming aware, and notify authorities where the law requires (including CERT-In in India).",
      ],
    },
    {
      heading: "Children",
      body: ["HR+ is a workplace tool for adults and isn't meant for anyone under 18."],
    },
    {
      heading: "Contact",
      body: [
        `${contact} We'll answer privacy requests within 30 days.`,
        `Grievance officer (India): ${OPERATOR.name}, ${OPERATOR.place}, ${OPERATOR.email} (subject "Grievance"). We acknowledge complaints within 24 hours and resolve them within 15 days. If you're not satisfied, you can complain to the Data Protection Board of India.`,
      ],
    },
  ],
};

export const COOKIES: LegalDoc = {
  slug: "cookies",
  title: "Cookie policy",
  summary: "HR+ only uses what it needs to work. No tracking, no advertising cookies, so there's nothing to opt out of.",
  sections: [
    {
      heading: "Cookies we set",
      body: [
        'hrp_session: keeps you signed in. Essential, HTTP-only, secure, 14 days (or until you close the browser if "Remember me" is off).',
        "hrp_lang: remembers your language. Functional, 1 year.",
      ],
    },
    {
      heading: "Stored in your browser",
      body: [
        "Your colour scheme and light or dark mode (hrp-scheme, hrp-theme), whether you've hidden Pip, and your current chat with Pip (cleared when the tab closes). This never leaves your device.",
      ],
    },
    {
      heading: "What we don't use",
      body: [
        "No advertising, social media or other third-party cookies. We measure page speed and visits with Cloudflare Web Analytics, which is cookieless and doesn't track you across sites. The sign-up and contact forms run Cloudflare Turnstile, a bot check that may keep a short-lived, strictly necessary token in your browser while you fill in the form. Because we only use strictly necessary and preference storage, we don't show a consent banner. If that ever changes, we'll ask for consent first.",
      ],
    },
  ],
};

export const SECURITY: LegalDoc = {
  slug: "security",
  title: "Security",
  summary: "How we protect your company's data, and how to report a vulnerability.",
  sections: [
    {
      heading: "Isolation",
      body: [
        "Every company gets its own database inside a Cloudflare Durable Object. There is no shared table holding several companies' records, so one company can't query another's data. Inside a company, every request checks the person's role before reading or changing anything.",
      ],
    },
    {
      heading: "Accounts",
      body: [
        "Passwords are hashed with PBKDF2-SHA256. Anyone can turn on two-step sign-in with an authenticator app. Sign-in and password resets are throttled per email and per network and lock for 15 minutes after repeated failures, with the same message whether or not an email exists. Setting a new password signs out every other session. Access links expire (resets after an hour) and work once.",
      ],
    },
    {
      heading: "In the app",
      body: [
        "HTTPS everywhere with HSTS, a strict content security policy, secure HTTP-only same-site cookies, CSRF protection on every form, validated input on every action, uploads limited to known file types and checked by content, and files served in a sandbox. Payroll is calculated on the server only.",
        "Every request passes edge rate limits (per person, per network and tighter for sign-in, the API and exports), oversize requests and probes for other software are refused before reaching the app, and actions people could spam (posts, comments, letters, uploads) have per-person limits.",
        "The assistant only sees data the asker's role is allowed to see, treats documents as data rather than instructions, is rate limited, and never acts on your behalf.",
        "Important actions (approvals, payroll, signatures, exports, settings) are recorded in an audit log admins can read.",
      ],
    },
    {
      heading: "Reporting a vulnerability",
      body: [
        `Please report security issues privately to ${OPERATOR.email} (subject "Security") rather than publicly. Give us reasonable time to fix them before disclosure; we won't take action against good-faith research that avoids other people's data and service disruption.`,
      ],
    },
  ],
};

export const REFUNDS: LegalDoc = {
  slug: "refunds",
  title: "Refund policy",
  summary: "Free and trial use never cost anything. If Growth doesn't work for you within 30 days of your first payment, we refund it in full.",
  sections: [
    {
      heading: "What's never charged",
      body: [
        "The Free plan, the 30-day Growth trial and the free Growth period for companies that joined before paid plans began. No card is needed for any of them, and nothing turns into a charge without an admin choosing to upgrade.",
      ],
    },
    {
      heading: "Your first 30 days on Growth",
      body: [
        "If HR+ doesn't work for you within 30 days of your company's first Growth payment, email us from an admin's address and we'll refund that first payment in full, GST included. No form and no reasons needed. Your company moves back to the Free plan and keeps all its data.",
      ],
    },
    {
      heading: "After that",
      body: [
        "Later payments aren't refunded, but you can cancel at any time in Settings → Plan & billing. Cancelling stops the next renewal and Growth stays on until the end of the period you already paid for. You can export all your data whenever you like, before or after cancelling.",
        "If we charged you by mistake (a double charge, the wrong number of people, or a renewal after you cancelled), we refund the extra amount in full whenever you tell us.",
      ],
    },
    {
      heading: "How refunds reach you",
      body: [
        "Refunds go back to the card, UPI or bank account you paid with, through Razorpay. We start them within 2 working days of agreeing; your bank usually shows the money within 5 to 7 working days. Indian companies get a GST credit note for the refunded amount.",
        `To ask for a refund, email ${OPERATOR.email} with your company name. Questions or a refund that hasn't arrived: same address; a person reads it.`,
      ],
    },
  ],
};

export const ACCESSIBILITY: LegalDoc = {
  slug: "accessibility",
  title: "Accessibility",
  summary: "HR+ aims to work for everyone at work, including people who use a keyboard, a screen reader, zoom or reduced motion.",
  sections: [
    {
      heading: "What we aim for",
      body: [
        "We build HR+ to the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA, in light and dark mode, in all its languages, on phones and computers.",
      ],
    },
    {
      heading: "What we do",
      body: [
        "Text and controls meet AA contrast in both colour schemes, and status is never shown by colour alone. Everything can be reached with a keyboard, with a visible focus ring and a skip link; dialogs keep focus inside and return it when they close.",
        "Every form field has a label, errors say what's wrong next to the field and keep what you typed, and results that arrive later are announced to screen readers. Text fields are at least 16px on phones so they don't zoom unexpectedly, and touch targets are at least 44px.",
        "Animations follow your system's reduced-motion setting, the page language and direction are set for each language (including right-to-left), and pictures carry text alternatives.",
      ],
    },
    {
      heading: "Known gaps",
      body: [
        "We haven't yet checked every page at 400% zoom; that check is in progress. Photos people post to the company feed only have the description their author gives them.",
      ],
    },
    {
      heading: "Tell us",
      body: [
        `If something in HR+ is hard to use with your setup, email ${OPERATOR.email} (subject "Accessibility") with the page and what happened. We reply within 5 working days and, where we can, offer another way to get the task done while we fix it.`,
      ],
    },
  ],
};

export const LEGAL_DOCS = [TERMS, PRIVACY, COOKIES, REFUNDS, SECURITY, ACCESSIBILITY];
