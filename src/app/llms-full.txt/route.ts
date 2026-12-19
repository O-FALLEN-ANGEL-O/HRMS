import { CONTACT, FAQ, FEATURES, SITE_UPDATED, SUMMARY } from "@/lib/site-facts";

/** The long version of llms.txt: every feature and every FAQ answer, as plain Markdown. */
export const dynamic = "force-static";

export function GET() {
  const body = `# HR+ (full)

> ${SUMMARY}

Updated ${SITE_UPDATED}. Website: ${CONTACT.app}. Contact: ${CONTACT.email}. Made by ${CONTACT.owner}, ${CONTACT.place}.

## Features

${FEATURES.map((f) => `- ${f}`).join("\n")}

## Questions and answers

${FAQ.map((f) => `### ${f.q}\n\n${f.a}`).join("\n\n")}
`;
  return new Response(body, { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=86400" } });
}
