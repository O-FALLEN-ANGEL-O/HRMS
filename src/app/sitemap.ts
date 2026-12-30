import type { MetadataRoute } from "next";
import { EFFECTIVE, OPERATOR } from "@/lib/legal";
import { SITE_UPDATED } from "@/lib/site-facts";
import { FEATURE_PAGES } from "@/lib/feature-pages";
import { GUIDE, guideSlug } from "@/lib/assistant/intents";
import { CHANGELOG } from "@/lib/changelog";

export default function sitemap(): MetadataRoute.Sitemap {
  const u = (p: string) => `${OPERATOR.appUrl}${p}`;
  return [
    { url: u("/"), lastModified: SITE_UPDATED, changeFrequency: "weekly", priority: 1 },
    { url: u("/signup"), lastModified: SITE_UPDATED, changeFrequency: "monthly", priority: 0.8 },
    { url: u("/login"), lastModified: SITE_UPDATED, changeFrequency: "yearly", priority: 0.5 },
    { url: u("/pricing"), lastModified: SITE_UPDATED, changeFrequency: "monthly", priority: 0.9 },
    { url: u("/features"), lastModified: SITE_UPDATED, changeFrequency: "monthly", priority: 0.9 },
    ...FEATURE_PAGES.map((f) => ({ url: u(`/features/${f.slug}`), lastModified: SITE_UPDATED, changeFrequency: "monthly" as const, priority: 0.7 })),
    { url: u("/help"), lastModified: SITE_UPDATED, changeFrequency: "weekly", priority: 0.6 },
    ...GUIDE.map((g) => ({ url: u(`/help/${guideSlug(g.title)}`), lastModified: SITE_UPDATED, changeFrequency: "monthly" as const, priority: 0.4 })),
    { url: u("/changelog"), lastModified: CHANGELOG[0]!.date, changeFrequency: "weekly", priority: 0.5 },
    { url: u("/support"), lastModified: SITE_UPDATED, changeFrequency: "yearly", priority: 0.4 },
    { url: u("/status"), lastModified: SITE_UPDATED, changeFrequency: "always", priority: 0.3 },
    ...["/terms", "/privacy", "/cookies", "/refunds", "/security", "/accessibility"].map((p) => ({ url: u(p), lastModified: EFFECTIVE, changeFrequency: "yearly" as const, priority: 0.3 })),
  ];
}
