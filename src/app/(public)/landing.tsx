"use client";

import Link from "@/components/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  BarChart3,
  Briefcase,
  CalendarClock,
  ChevronDown,
  Clock,
  FileSignature,
  Globe2,
  Languages,
  LogIn,
  TreePalm,
  Wallet,
  Bot,
} from "lucide-react";
import { signInAs } from "../actions/auth";
import { ShiftDial, useClock } from "@/components/shift-dial";
import { Avatar, Button, SubmitButton } from "@/components/ui-base";
import { ThemeToggle } from "@/components/theme-toggle";
import { SiteFooter } from "@/components/site-footer";
import { LanguageMenu } from "@/components/language-menu";
import { Logo } from "@/components/logo";
import { useLang, useT } from "@/lib/i18n/client";
import { LANGUAGES } from "@/lib/i18n/core";
import { cn } from "@/lib/utils";
import { FAQ } from "@/lib/site-facts";

export type Persona = { code: string; role: string; name: string; title: string; does: string; hue: number; place: string };

const ROLE_LABEL: Record<string, string> = { admin: "Admin", hr: "HR", manager: "Manager", employee: "Employee", recruiter: "Recruiter" };

function PersonCard({ p, i }: { p: Persona; i: number }) {
  const t = useT();
  return (
    <form action={signInAs} className="group rise-in relative" style={{ ["--delay" as string]: "200ms", ["--i" as string]: i }}>
      <input type="hidden" name="code" value={p.code} />
      <button
        type="submit"
        className="panel hover:border-ink/30 flex w-full items-start gap-3 p-4 text-start transition-[border-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow)] focus-visible:outline-offset-4"
      >
        <Avatar name={p.name} hue={p.hue} size={42} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="font-display text-[1.05rem] font-semibold">{p.name}</span>
            <span className="text-ink-3 text-xs font-medium">{t(ROLE_LABEL[p.role]!)}</span>
          </span>
          <span className="text-ink-2 block text-sm">
            {t(p.title)} · {t(p.place)}
          </span>
          <span className="text-ink-2 mt-2 block text-sm leading-snug">{t(p.does)}</span>
          <span className="text-ink group-hover:text-marigold-ink mt-3 inline-flex items-center gap-1.5 text-sm font-medium">
            <LogIn className="size-4 rtl:-scale-x-100" aria-hidden /> {t("Sign in as {name}", { name: p.name.split(" ")[0]! })}
          </span>
        </span>
      </button>
    </form>
  );
}

function Connector({ className }: { className?: string }) {
  return <div aria-hidden className={cn("bg-line-strong mx-auto h-5 w-px", className)} />;
}

const FEATURES = [
  {
    icon: Wallet,
    title: "Payroll in local currency",
    body: "Built-in rules for India, the US, the UK, the UAE and Singapore: PF, PAYE, CPF, FICA and gratuity. Add any other country's contributions and tax brackets yourself.",
  },
  {
    icon: CalendarClock,
    title: "Shifts and rosters",
    body: "Plan the week on a drag-free grid, publish it, and let people swap shifts with a manager's OK. Overtime is worked out from clock-ins.",
  },
  {
    icon: FileSignature,
    title: "Documents and e-signatures",
    body: "Offer letters and contracts from templates, signed on any phone with a timestamped, tamper-evident record. Policies people must acknowledge.",
  },
  {
    icon: TreePalm,
    title: "Time off by country",
    body: "Each office gets its own leave types, weekend and public holidays, so a request in Dubai and one in London are both counted right.",
  },
  {
    icon: Clock,
    title: "Attendance in every time zone",
    body: "Clock in from anywhere with optional location. Every time is shown in the person's own office time.",
  },
  {
    icon: Briefcase,
    title: "Hiring and onboarding",
    body: "Job boards with AI resume match scores, then checklists that walk new joiners and leavers through their first and last days.",
  },
  {
    icon: Bot,
    title: "An HR assistant",
    body: "Answers questions from your own policies, triages helpdesk tickets and drafts reviews, in the language people ask in.",
  },
  {
    icon: BarChart3,
    title: "One view of the whole company",
    body: "Headcount, attrition, attendance and payroll cost across countries, converted to your reporting currency.",
  },
];

const OFFICE_CLOCKS = [
  { city: "Bengaluru", tz: "Asia/Kolkata" },
  { city: "Dubai", tz: "Asia/Dubai" },
  { city: "London", tz: "Europe/London" },
  { city: "Singapore", tz: "Asia/Singapore" },
  { city: "New York", tz: "America/New_York" },
];

function CityClock({ city, tz }: { city: string; tz: string }) {
  const t = useT();
  const time = useClock(tz, useLang());
  return (
    <li className="flex items-baseline justify-between gap-4 py-1.5">
      <span className="text-ink-2 text-sm">{t(city)}</span>
      <span className="font-display tabular text-sm font-semibold">{time || "—"}</span>
    </li>
  );
}

export function Landing({
  personas,
  everyone,
  error,
  reset,
  continueAs,
}: {
  personas: Persona[];
  everyone: { code: string; name: string; title: string; role: string; hue: number; place: string }[];
  error?: string;
  reset?: boolean;
  continueAs: { name: string; href: string } | null;
}) {
  const t = useT();
  const lang = useLang();
  const [tz, setTz] = useState<string | undefined>(undefined);
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone), []);
  const clock = useClock(tz, lang);
  const [showAll, setShowAll] = useState(false);
  const by = (code: string) => personas.find((p) => p.code === code);

  const card = (code: string, i: number) => {
    const p = by(code);
    return p ? <PersonCard p={p} i={i} /> : null;
  };

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-5 sm:px-8">
        <Logo />
        <nav className="flex items-center gap-1 sm:gap-2" aria-label={t("Main")}>
          <a href="#try" className="text-ink-2 hover:text-ink hidden px-2 text-sm font-medium sm:inline">
            {t("Live demo")}
          </a>
          <Link href="/features" className="text-ink-2 hover:text-ink hidden px-2 text-sm font-medium md:inline">
            {t("Features")}
          </Link>
          <Link href="/pricing" className="text-ink-2 hover:text-ink hidden px-2 text-sm font-medium sm:inline">
            {t("Pricing")}
          </Link>
          {continueAs ? (
            <Button asChild variant="outline" size="sm">
              <a href={continueAs.href}>{t("Continue as {name}", { name: continueAs.name.split(" ")[0]! })}</a>
            </Button>
          ) : (
            <Link href="/login" className="text-ink-2 hover:text-ink px-2 text-sm font-medium">
              {t("Sign in")}
            </Link>
          )}
          <LanguageMenu />
          <ThemeToggle />
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-16 sm:px-8">
        <section className="grid items-center gap-10 pt-6 pb-16 md:grid-cols-[1.1fr_0.9fr] md:pt-12">
          <div>
            <p className="rise-in text-marigold-ink mb-4 inline-flex items-center gap-2 text-sm font-medium">
              <Globe2 className="size-4" aria-hidden /> {t("For teams of 5 or 5,000, in any country")}
            </p>
            <h1 className="rise-in max-w-[16ch] text-[2.6rem] leading-[1.02] font-[680] sm:text-5xl md:text-[3.9rem]">
              {t("HR for every team, in every country.")}
            </h1>
            <p style={{ ["--delay" as string]: "250ms", ["--rise" as string]: "0px" }} className="rise-in text-ink-2 mt-5 max-w-[54ch] text-lg">
              {t(
                "People, shifts, time off, payroll in local currency, documents with e-signatures, hiring and reviews. Set up for your countries, holidays and language in minutes.",
              )}
            </p>
            <div style={{ ["--delay" as string]: "400ms" }} className="rise-in mt-7 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/signup">
                  {t("Set up your company")} <ArrowRight className="rtl:-scale-x-100" aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#try">{t("Try the live demo")}</a>
              </Button>
            </div>
            <p style={{ ["--delay" as string]: "500ms" }} className="rise-in text-ink-3 mt-4 text-sm">
              {t("Free for up to 10 people. No card needed.")}
            </p>
            {error ? (
              <p className="bg-rose-soft text-rose mt-4 rounded-lg px-3 py-2 text-sm">{t("That person couldn't be signed in. Pick someone from the list.")}</p>
            ) : null}
            {reset ? (
              <p className="bg-teal-soft text-teal mt-4 rounded-lg px-3 py-2 text-sm">{t("Demo data was reset. Pick someone to start again.")}</p>
            ) : null}
          </div>

          <div className="flex flex-col items-center gap-5">
            <ShiftDial size={260} checkIn={null} timeZone={tz} label={clock || " "} sublabel={t("Your time now")} />
            <div className="panel w-full max-w-xs px-4 py-2">
              <p className="text-ink-3 pt-1 text-xs">{t("Northwind Labs offices right now")}</p>
              <ul className="divide-line divide-y">
                {OFFICE_CLOCKS.map((c) => (
                  <CityClock key={c.city} {...c} />
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section aria-labelledby="features" className="cv-auto border-line border-t py-14">
          <h2 id="features" className="max-w-[24ch] text-3xl">
            {t("Everything a people team does, without the spreadsheets.")}
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f, i) => (
              <li key={f.title} className="panel rise-in p-5" style={{ ["--i" as string]: i }}>
                <f.icon className="text-marigold-ink size-6" aria-hidden />
                <h3 className="font-display mt-3 text-[1.05rem] font-semibold">{t(f.title)}</h3>
                <p className="text-ink-2 mt-1.5 text-sm leading-relaxed">{t(f.body)}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="world" className="cv-auto border-line grid gap-8 border-t py-14 md:grid-cols-2">
          <div>
            <h2 id="world" className="text-3xl">
              {t("Set up for where you work")}
            </h2>
            <p className="text-ink-2 mt-3 max-w-[48ch]">
              {t(
                "Add an office and HR+ fills in its currency, time zone, weekend, public holidays, leave types and payroll rules. Change anything that doesn't match your contracts.",
              )}
            </p>
            <ul className="mt-5 flex flex-wrap gap-2">
              {[
                ["🇮🇳", "India"],
                ["🇺🇸", "United States"],
                ["🇬🇧", "United Kingdom"],
                ["🇦🇪", "United Arab Emirates"],
                ["🇸🇬", "Singapore"],
              ].map(([flag, name]) => (
                <li key={name} className="border-line bg-surface inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm">
                  <span aria-hidden>{flag}</span> {t(name!)} <BadgeCheck className="text-teal size-4" aria-label={t("Payroll rules built in")} />
                </li>
              ))}
              <li className="text-ink-2 inline-flex items-center px-2 py-1 text-sm">{t("+ 40 more countries with your own rules")}</li>
            </ul>
          </div>
          <div>
            <h2 className="flex items-center gap-2 text-3xl">
              <Languages className="text-marigold-ink size-7" aria-hidden /> {t("In your language")}
            </h2>
            <p className="text-ink-2 mt-3 max-w-[48ch]">{t("Everyone picks their own language. Right-to-left scripts are fully supported.")}</p>
            <ul className="mt-5 flex flex-wrap gap-2">
              {LANGUAGES.map((l) => (
                <li key={l.code} lang={l.code} className="border-line bg-surface rounded-full border px-3 py-1 text-sm">
                  {l.native}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="try" aria-labelledby="who" className="cv-auto border-line scroll-mt-6 border-t pt-12" style={{ "--cv-h": "900px" } as React.CSSProperties}>
          <div className="mb-6">
            <h2 id="who" className="text-3xl">
              {t("Try it as someone at Northwind Labs")}
            </h2>
            <p className="text-ink-2 mt-1 max-w-[62ch]">
              {t(
                "A fictional company with offices in five countries. Each person sees what their role allows; approvals flow up the reporting line shown here.",
              )}
            </p>
          </div>

          <div className="mx-auto max-w-4xl">
            <div className="mx-auto max-w-sm">{card("E001", 0)}</div>
            <div
              aria-hidden
              className="border-line-strong relative mx-auto hidden h-6 max-w-[calc(50%+2px)] border-x border-t md:block"
              style={{ marginTop: 20 }}
            />
            <Connector className="md:hidden" />
            <div className="grid gap-x-8 md:grid-cols-2">
              <div>
                {card("E002", 1)}
                <Connector />
                {card("E005", 3)}
              </div>
              <div className="mt-5 md:mt-0">
                {card("E003", 2)}
                <Connector />
                {card("E004", 4)}
              </div>
            </div>
            <h3 className="font-display mt-10 mb-3 text-lg font-semibold">{t("Around the world")}</h3>
            <div className="grid gap-4 md:grid-cols-2">
              {card("E030", 5)}
              {card("E034", 6)}
            </div>
          </div>

          {everyone.length ? (
            <div className="mx-auto mt-10 max-w-4xl">
              <button
                onClick={() => setShowAll((s) => !s)}
                aria-expanded={showAll}
                className="text-ink-2 hover:text-ink inline-flex items-center gap-1.5 text-sm font-medium"
              >
                <ChevronDown className={cn("size-4 transition-transform", showAll && "rotate-180")} aria-hidden />
                {t("Or sign in as anyone else at Northwind Labs ({n})", { n: everyone.length })}
              </button>
              {showAll ? (
                <ul style={{ ["--rise" as string]: "-6px" }} className="rise-in mt-3 grid gap-1 overflow-hidden sm:grid-cols-2">
                  {everyone.map((e) => (
                    <li key={e.code}>
                      <form action={signInAs} className="hover:bg-surface flex items-center gap-3 rounded-lg px-2 py-1.5">
                        <input type="hidden" name="code" value={e.code} />
                        <Avatar name={e.name} hue={e.hue} size={30} />
                        <span className="min-w-0 flex-1 text-sm leading-tight">
                          <span className="block truncate font-medium">{e.name}</span>
                          <span className="text-ink-3 block truncate text-xs">
                            {e.title} · {e.place}
                          </span>
                        </span>
                        <SubmitButton size="sm" variant="ghost" pendingLabel={t("Signing in")}>
                          {t("Sign in")}
                        </SubmitButton>
                      </form>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </section>

        <section aria-labelledby="faq" className="cv-auto border-line mt-16 border-t pt-12" style={{ "--cv-h": "720px" } as React.CSSProperties}>
          <h2 id="faq" className="text-3xl">
            {t("Questions people ask")}
          </h2>
          <div className="divide-line border-line mt-6 divide-y border-y">
            {FAQ.map((f) => (
              <details key={f.q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-medium [&::-webkit-details-marker]:hidden">
                  <h3 className="font-display text-[1.05rem] font-semibold">{t(f.q)}</h3>
                  <span aria-hidden className="text-ink-3 text-xl transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="text-ink-2 mt-2 max-w-[70ch] leading-relaxed">{t(f.a)}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="cv-auto border-line mt-16 rounded-[var(--radius-panel)] border px-6 py-10 text-center" style={{ "--cv-h": "260px" } as React.CSSProperties}>
          <h2 className="text-3xl">{t("Bring your own team")}</h2>
          <p className="text-ink-2 mx-auto mt-2 max-w-[50ch]">
            {t("Create your company, add your offices and invite people. Your data lives in its own database, separate from every other company.")}
          </p>
          <Button asChild size="lg" className="mt-6">
            <Link href="/signup">
              {t("Set up your company")} <ArrowRight className="rtl:-scale-x-100" aria-hidden />
            </Link>
          </Button>
        </section>
      </main>

      <p className="text-ink-3 mx-auto max-w-6xl px-5 pb-4 text-sm sm:px-8">
        {t("Northwind Labs and everyone in it are fictional; demo data resets every night.")}
      </p>
      <SiteFooter t={t} />
    </div>
  );
}
