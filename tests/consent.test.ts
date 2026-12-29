import { describe, expect, it } from "vitest";
import { PRODUCT_NEWS_CONSENT_SINCE, coversProductNews } from "@/lib/consent";

describe("product-news consent", () => {
  it("covers only opt-ins from the new wording on", () => {
    const since = Date.parse(PRODUCT_NEWS_CONSENT_SINCE);
    expect(coversProductNews(new Date(since))).toBe(true);
    expect(coversProductNews(new Date(since + 1000))).toBe(true);
    expect(coversProductNews(new Date(since - 1000))).toBe(false);
    expect(coversProductNews(null)).toBe(false);
  });
});
