import { OPERATOR } from "@/lib/legal";

export function GET() {
  const expires = new Date(Date.now() + 365 * 86_400_000).toISOString();
  return new Response(
    `Contact: mailto:${OPERATOR.email}\nContact: ${OPERATOR.contactUrl}\nPolicy: ${OPERATOR.appUrl}/security\nPreferred-Languages: en\nCanonical: ${OPERATOR.appUrl}/.well-known/security.txt\nExpires: ${expires}\n`,
    {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" },
    },
  );
}
