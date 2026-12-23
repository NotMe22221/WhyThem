import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import { SITE_URL } from "@/lib/seo";
import { ARTICLES, PUBLIC_PAGES } from "@/lib/content-pages";

/** Prerendered sitemap with real last-modified dates. Leaderboards are added once the first one is published. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheLife("hours");
  return [...PUBLIC_PAGES, ...ARTICLES].map((p) => ({ url: `${SITE_URL}${p.path === "/" ? "" : p.path}`, lastModified: p.updated }));
}
