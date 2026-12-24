import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { SITE_URL } from "@/lib/seo";
import { ARTICLES, PUBLIC_PAGES } from "@/lib/content-pages";
import { publishedBoards } from "@/lib/leaderboards";

/** Prerendered sitemap with real last-modified dates, plus every published AI leaderboard (refreshed when one is saved). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheLife("hours");
  cacheTag("leaderboards");
  const pages = [...PUBLIC_PAGES, ...ARTICLES].map((p) => ({ url: `${SITE_URL}${p.path === "/" ? "" : p.path}`, lastModified: p.updated }));
  const boards = await publishedBoards();
  if (!boards.length) return pages;
  return [
    ...pages,
    { url: `${SITE_URL}/ai-leaderboard`, lastModified: boards[0].updatedAt },
    ...boards.map((b) => ({ url: `${SITE_URL}/ai-leaderboard/${b.slug}`, lastModified: b.updatedAt })),
  ];
}
