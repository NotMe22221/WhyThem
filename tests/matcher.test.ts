import { describe, expect, it } from "vitest";
import { findBrands, slugKey, type TrackedBrand } from "@/lib/analysis/matcher";
import { classifySource, domainOfUrl, normalizeDomain } from "@/lib/domains";

const brands: TrackedBrand[] = [
  { key: "target", name: "Brightdesk", domain: "brightdesk.io", isTarget: true },
  { key: "hubspot", name: "HubSpot", domain: "hubspot.com" },
  { key: "monday", name: "Monday", domain: "monday.com", aliases: ["monday.com"] },
];

describe("findBrands", () => {
  it("finds brands in order of first mention", () => {
    const hits = findBrands("Top picks: 1. **HubSpot** 2. Brightdesk — great for small teams.", brands);
    expect(hits.map((h) => h.key)).toEqual(["hubspot", "target"]);
  });

  it("matches domains as mentions", () => {
    expect(findBrands("See brightdesk.io for pricing.", brands).map((h) => h.key)).toEqual(["target"]);
  });

  it("does not match common words used in lower case", () => {
    expect(findBrands("We meet every monday to review the pipeline.", brands)).toEqual([]);
    expect(findBrands("Monday is a popular work OS.", brands).map((h) => h.key)).toEqual(["monday"]);
  });

  it("does not match inside other words", () => {
    expect(findBrands("The HubSpotter community", brands)).toEqual([]);
  });
});

describe("domains", () => {
  it("normalizes user input", () => {
    expect(normalizeDomain("https://www.Acme-Widgets.com/pricing?x=1")).toBe("acme-widgets.com");
    expect(normalizeDomain("app.acme-widgets.co.uk")).toBe("acme-widgets.co.uk");
    expect(normalizeDomain("not a domain")).toBeNull();
  });
  it("keeps hosting-platform subdomains as the full host", () => {
    expect(normalizeDomain("mystore.myshopify.com")).toBe("mystore.myshopify.com");
    expect(normalizeDomain("https://my-app.vercel.app/pricing")).toBe("my-app.vercel.app");
    expect(normalizeDomain("janedoe.github.io")).toBe("janedoe.github.io");
    expect(normalizeDomain("mysite.netlify.app")).toBe("mysite.netlify.app");
    expect(normalizeDomain("studio.webflow.io")).toBe("studio.webflow.io");
    expect(normalizeDomain("mybiz.wixsite.com")).toBe("mybiz.wixsite.com");
    expect(normalizeDomain("www.mystore.myshopify.com")).toBe("mystore.myshopify.com");
    // The platform itself still resolves.
    expect(normalizeDomain("vercel.app")).toBe("vercel.app");
    // Ordinary multi-label hosts still collapse.
    expect(normalizeDomain("newsletter.substack.com")).toBe("substack.com");
  });
  it("matches citations with the same rule", () => {
    expect(domainOfUrl("https://mystore.myshopify.com/products/x")).toBe("mystore.myshopify.com");
    expect(domainOfUrl("https://www.g2.com/products/x")).toBe("g2.com");
  });
  it("classifies common AI sources", () => {
    expect(classifySource("https://www.reddit.com/r/sales/comments/1", undefined, "x.com", [])).toBe("reddit");
    expect(classifySource("https://www.g2.com/products/x/reviews", undefined, "x.com", [])).toBe("review");
    expect(classifySource("https://x.com/pricing", undefined, "x.com", [])).toBe("own");
    expect(classifySource("https://rival.com/vs", undefined, "x.com", ["rival.com"])).toBe("competitor");
  });
});

it("slugKey is stable", () => {
  expect(slugKey("Umbrella Co.")).toBe(slugKey("umbrella co"));
});
