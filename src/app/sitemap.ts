import type { MetadataRoute } from "next";
import { EFFECTIVE, OPERATOR } from "@/lib/legal";

export default function sitemap(): MetadataRoute.Sitemap {
  const u = (p: string) => `${OPERATOR.appUrl}${p}`;
  return [
    { url: u("/"), changeFrequency: "weekly", priority: 1 },
    { url: u("/signup"), changeFrequency: "monthly", priority: 0.8 },
    { url: u("/login"), changeFrequency: "yearly", priority: 0.5 },
    ...["/terms", "/privacy", "/cookies", "/security"].map((p) => ({ url: u(p), lastModified: EFFECTIVE, changeFrequency: "yearly" as const, priority: 0.3 })),
  ];
}
