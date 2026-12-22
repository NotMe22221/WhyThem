import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/env";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/pricing", "/agencies", "/ai-leaderboard", "/sample", "/methodology", "/legal/terms", "/legal/privacy", "/legal/refunds"].map((p) => ({
    url: `${appUrl}${p}`,
    changeFrequency: p === "" ? "weekly" : "monthly",
    priority: p === "" ? 1 : p.startsWith("/legal") ? 0.2 : 0.7,
  }));
}
