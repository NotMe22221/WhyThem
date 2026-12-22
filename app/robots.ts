import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/env";

/** Public marketing pages are open to search and AI crawlers; reports, accounts and APIs are not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/t/*/opengraph-image"], disallow: ["/r/", "/t/", "/p/", "/admin", "/agency", "/api/", "/checkout"] }],
    sitemap: `${appUrl}/sitemap.xml`,
  };
}
