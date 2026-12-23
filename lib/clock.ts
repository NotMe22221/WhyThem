import { cacheLife } from "next/cache";

/**
 * "Now" for prerendered pages: cached for about an hour, so static pages (prices, structured data,
 * metadata) flip on their own after a deadline like the launch price, without a redeploy.
 */
export async function cachedNow() {
  "use cache";
  cacheLife("hours");
  return Date.now();
}
