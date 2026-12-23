import { eq, ne } from "drizzle-orm";
import { DEMO_ORG_ID, orgDb, schema } from "@/db/client";
import { getCurrentUser } from "@/lib/auth";
import { Landing, type Persona } from "./landing";
import { CONTACT, FAQ, FEATURES, SITE_UPDATED, SUMMARY } from "@/lib/site-facts";

export const dynamic = "force-dynamic";

const PERSONAS: Omit<Persona, "hue" | "place">[] = [
  {
    code: "E001",
    role: "admin",
    name: "Meera Iyer",
    title: "Head of Operations",
    does: "Runs payroll in five countries, sees company-wide analytics and sets up offices.",
  },
  {
    code: "E002",
    role: "hr",
    name: "Arjun Rao",
    title: "HR Business Partner",
    does: "Onboards two new joiners, sends contracts for signature, handles tickets and surveys.",
  },
  {
    code: "E005",
    role: "recruiter",
    name: "Sana Qureshi",
    title: "Talent Partner",
    does: "Moves candidates through five open roles with resume match scores.",
  },
  {
    code: "E003",
    role: "manager",
    name: "Kavya Nair",
    title: "Engineering Manager",
    does: "Has leave, attendance and expense requests waiting, plus reviews to write.",
  },
  {
    code: "E004",
    role: "employee",
    name: "Rohan Desai",
    title: "Frontend Engineer",
    does: "Clocks in, applies for leave, signs an NDA, reads payslips, asks the HR assistant.",
  },
  {
    code: "E030",
    role: "manager",
    name: "Oliver Bennett",
    title: "Sales Director, Europe",
    does: "Leads a team in London and New York, paid in pounds and dollars.",
  },
  {
    code: "E034",
    role: "employee",
    name: "Layla Haddad",
    title: "Support Specialist",
    does: "Works a rotating shift roster in Dubai and has a shift swap waiting for approval.",
  },
];

async function loadDemo() {
  try {
    const db = await orgDb(DEMO_ORG_ID);
    return await db
      .select({
        code: schema.employees.code,
        name: schema.employees.name,
        title: schema.employees.title,
        role: schema.employees.role,
        hue: schema.employees.hue,
        place: schema.offices.city,
      })
      .from(schema.employees)
      .leftJoin(schema.offices, eq(schema.employees.officeId, schema.offices.id))
      .where(ne(schema.employees.status, "exited"))
      .orderBy(schema.employees.name);
  } catch (err) {
    console.error("landing: demo company unavailable", err);
    return [];
  }
}

export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string }> }) {
  const [user, everyone, sp] = await Promise.all([getCurrentUser().catch(() => null), loadDemo(), searchParams]);
  const byCode = new Map(everyone.map((e) => [e.code, e]));
  const personas = PERSONAS.map((p) => ({ ...p, hue: byCode.get(p.code)?.hue ?? 210, place: byCode.get(p.code)?.place ?? "" }));
  const app = CONTACT.app;
  // One graph: who makes HR+, the site, the product and its FAQ (the FAQ is also visible on the page).
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Person", "@id": `${app}/#maker`, name: CONTACT.owner, url: CONTACT.site, email: `mailto:${CONTACT.email}` },
      { "@type": "WebSite", "@id": `${app}/#site`, url: app, name: "HR+", inLanguage: ["en", "hi", "ar", "es", "fr"], publisher: { "@id": `${app}/#maker` } },
      {
        "@type": "SoftwareApplication",
        "@id": `${app}/#app`,
        name: "HR+",
        applicationCategory: "BusinessApplication",
        applicationSubCategory: "Human resources management",
        operatingSystem: "Web, Android, iOS (installable web app)",
        url: app,
        description: SUMMARY,
        featureList: FEATURES,
        dateModified: SITE_UPDATED,
        offers: [
          { "@type": "Offer", name: "Free", price: "0", priceCurrency: "INR", description: "Every feature for up to 10 people" },
          {
            "@type": "Offer",
            name: "Growth",
            price: "99",
            priceCurrency: "INR",
            description: "Per active person per month, plus GST. Yearly billing: 2 months free. 30-day free trial.",
            url: "https://hr.praxel.space/pricing",
          },
        ],
        author: { "@id": `${app}/#maker` },
      },
      {
        "@type": "FAQPage",
        "@id": `${app}/#faq`,
        mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Landing
        personas={personas}
        everyone={everyone.map((e) => ({ ...e, place: e.place ?? "" }))}
        error={sp.error}
        reset={sp.reset === "1"}
        continueAs={user ? { name: user.name, href: "/home" } : null}
      />
    </>
  );
}
