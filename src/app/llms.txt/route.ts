import { CONTACT, FAQ, SUMMARY } from "@/lib/site-facts";

/** llms.txt (llmstxt.org): a short, plain map of the site for AI assistants and answer engines. */
export const dynamic = "force-static";

export function GET() {
  const u = (p: string) => `${CONTACT.app}${p}`;
  const body = `# HR+

> ${SUMMARY}

Free for up to 10 people; Growth ₹99 per person a month in India ($2 elsewhere), see /pricing. Made by ${CONTACT.owner}, ${CONTACT.place}. Contact: ${CONTACT.email}

## Product

- [Home](${u("/")}): what HR+ does, countries, languages and a live demo
- [Sign up](${u("/signup")}): set up a company
- [Full feature list and answers](${u("/llms-full.txt")})

## Policies

- [Privacy policy](${u("/privacy")}): what data HR+ keeps, why, for how long, and your rights
- [Terms of service](${u("/terms")})
- [Cookie policy](${u("/cookies")}): essential cookies only
- [Refund policy](${u("/refunds")}): full refund of the first Growth payment within 30 days
- [Security](${u("/security")}): how HR+ protects data and how to report a problem
- [Accessibility](${u("/accessibility")}): WCAG 2.2 AA aim, known gaps and how to report a barrier

## Common questions

${FAQ.slice(1, 5)
  .map((f) => `- ${f.q} ${f.a}`)
  .join("\n")}
`;
  return new Response(body, { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=86400" } });
}
