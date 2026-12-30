import type { MetadataRoute } from "next";
import { OPERATOR } from "@/lib/legal";

const PUBLIC = [
  "/",
  "/pricing",
  "/features",
  "/help",
  "/changelog",
  "/support",
  "/status",
  "/terms",
  "/privacy",
  "/cookies",
  "/refunds",
  "/security",
  "/accessibility",
  "/login",
  "/signup",
  "/llms.txt",
  "/llms-full.txt",
];
const PRIVATE = ["/api/", "/home", "/invite/", "/verify/", "/demo"];

/**
 * Search engines and AI answer engines (ChatGPT, Claude, Perplexity, Gemini, Apple) may read
 * the public pages so HR+ can be found and cited; the app itself stays off limits.
 */
const AI_BOTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: PUBLIC, disallow: PRIVATE },
      { userAgent: AI_BOTS, allow: PUBLIC, disallow: PRIVATE },
    ],
    sitemap: `${OPERATOR.appUrl}/sitemap.xml`,
    host: OPERATOR.appUrl,
  };
}
