import type { MetadataRoute } from "next";

import { SITE } from "@/lib/seo";

// What search engines may look at: everything but the API. The workspace and share links (/app, /p/,
// /s/) stay crawlable on purpose: they say noindex, and a crawler blocked here never reads that, so
// Google would index a shared link's bare address ("Indexed, though blocked by robots.txt").

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/"] },
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
