import { describe, expect, it } from "vitest";
import { article, isPlural, uniq, withArticle } from "@/lib/analysis/grammar";
import { templatePrompts } from "@/lib/pipeline/prompts";
import type { BrandProfile } from "@/lib/pipeline/site";

describe("grammar helpers", () => {
  it("detects plural category names", () => {
    expect(isPlural("products and services")).toBe(true);
    expect(isPlural("sales tools")).toBe(true);
    expect(isPlural("CRM software")).toBe(false);
    expect(isPlural("analytics")).toBe(false);
    expect(isPlural("business")).toBe(false);
    expect(isPlural("SaaS")).toBe(false);
    expect(isPlural("email marketing platform")).toBe(false);
  });
  it("picks a/an by sound", () => {
    expect(article("email tool")).toBe("an");
    expect(article("CRM")).toBe("a");
    expect(article("SEO agency")).toBe("an");
    expect(article("HR platform")).toBe("an");
    expect(article("unified inbox")).toBe("a");
    expect(article("invoicing app")).toBe("an");
    expect(withArticle("products and services")).toBe("products and services");
    expect(withArticle("accounting software")).toBe("accounting software");
    expect(withArticle("invoicing app")).toBe("an invoicing app");
  });
  it("de-duplicates domains", () => {
    expect(uniq(["g2.com", "G2.com", "capterra.com", "g2.com"])).toEqual(["g2.com", "capterra.com"]);
  });
});

const profile = (category: string): BrandProfile => ({
  brandName: "Zenlead",
  aliases: [],
  oneLiner: "",
  category,
  subcategories: [],
  icps: ["small businesses", "growing teams"],
  useCases: [],
  differentiators: [],
  pricingModel: null,
  isLocalBusiness: false,
  serviceArea: null,
  keyFacts: [],
  competitorGuesses: [],
});

describe("template prompts", () => {
  const bad = /\b(a|an) (products|small businesses|growing teams|startups|agencies)\b|I run (small businesses|growing teams)|\ban [bcdfgjkpqtvwz]/i;
  for (const cat of ["products and services", "CRM software", "email marketing tool"]) {
    it(`reads correctly for “${cat}”`, () => {
      const out = templatePrompts(profile(cat), [{ key: "northwind", name: "Northwind", domain: "northwind.com" }], 30);
      expect(out.length).toBeGreaterThan(10);
      for (const p of out) expect(p.text).not.toMatch(bad);
    });
  }
  it("uses plural agreement for plural categories", () => {
    const texts = templatePrompts(profile("products and services"), [], 30).map((p) => p.text);
    expect(texts.some((t) => t.startsWith("Recommend products and services that are good for"))).toBe(true);
    expect(texts.join(" ")).not.toMatch(/the market leader|that.s still/);
    expect(texts.some((t) => t.startsWith("What are the best products and services"))).toBe(true);
  });
});
