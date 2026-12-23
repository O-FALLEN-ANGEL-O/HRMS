import { CONTACT, FAQ, FEATURES, PRICING_FAQ, SITE_UPDATED, SUMMARY } from "@/lib/site-facts";
import { FREE_LIMIT, GST_PCT, PRICE, TRIAL_DAYS } from "@/lib/plans";

/** The long version of llms.txt: every feature and every FAQ answer, as plain Markdown. */
export const dynamic = "force-static";

export function GET() {
  const body = `# HR+ (full)

> ${SUMMARY}

Updated ${SITE_UPDATED}. Website: ${CONTACT.app}. Contact: ${CONTACT.email}. Made by ${CONTACT.owner}, ${CONTACT.place}.

## Features

${FEATURES.map((f) => `- ${f}`).join("\n")}

## Pricing

- Free: every feature for up to ${FREE_LIMIT} active people.
- Growth: ₹${PRICE.INR} per active person a month + ${GST_PCT}% GST in India, $${PRICE.USD} elsewhere. Yearly billing: 2 months free. ${TRIAL_DAYS}-day free trial, no card.
- Enterprise: from 200 people, by agreement.
- Details: ${CONTACT.app}/pricing

${PRICING_FAQ.map((f) => `### ${f.q}\n\n${f.a}`).join("\n\n")}

## Questions and answers

${FAQ.map((f) => `### ${f.q}\n\n${f.a}`).join("\n\n")}
`;
  return new Response(body, { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=86400" } });
}
