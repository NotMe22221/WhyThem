import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

const PRIVATE = ["/r/", "/p/", "/admin", "/agency", "/api/", "/checkout"];

/**
 * Public pages are open to search and AI crawlers. Private report pages are also marked noindex by header,
 * so Google and Bing may fetch them to see that; everyone else is kept out.
 * Link-preview bots may read free-check pages (/t/) so shared results show a proper card.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: ["/", "/t/*/opengraph-image"], disallow: [...PRIVATE, "/t/"] },
      { userAgent: ["Googlebot", "Bingbot"], allow: ["/"], disallow: ["/admin", "/agency", "/api/", "/checkout"] },
      {
        userAgent: ["Twitterbot", "LinkedInBot", "facebookexternalhit", "Slackbot-LinkExpanding", "Discordbot", "WhatsApp", "TelegramBot"],
        allow: ["/"],
        disallow: PRIVATE,
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
