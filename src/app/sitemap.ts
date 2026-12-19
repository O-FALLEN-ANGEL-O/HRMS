import type { MetadataRoute } from "next";
import { EFFECTIVE, OPERATOR } from "@/lib/legal";
import { SITE_UPDATED } from "@/lib/site-facts";

export default function sitemap(): MetadataRoute.Sitemap {
  const u = (p: string) => `${OPERATOR.appUrl}${p}`;
  return [
    { url: u("/"), lastModified: SITE_UPDATED, changeFrequency: "weekly", priority: 1 },
    { url: u("/signup"), lastModified: SITE_UPDATED, changeFrequency: "monthly", priority: 0.8 },
    { url: u("/login"), lastModified: SITE_UPDATED, changeFrequency: "yearly", priority: 0.5 },
    ...["/terms", "/privacy", "/cookies", "/security"].map((p) => ({ url: u(p), lastModified: EFFECTIVE, changeFrequency: "yearly" as const, priority: 0.3 })),
  ];
}
