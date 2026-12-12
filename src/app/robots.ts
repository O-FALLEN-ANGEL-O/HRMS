import type { MetadataRoute } from "next";
import { OPERATOR } from "@/lib/legal";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: ["/", "/terms", "/privacy", "/cookies", "/security", "/login", "/signup"], disallow: ["/api/", "/home", "/invite/", "/demo"] },
    ],
    sitemap: `${OPERATOR.appUrl}/sitemap.xml`,
    host: OPERATOR.appUrl,
  };
}
