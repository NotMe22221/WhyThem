import { describe, expect, it } from "vitest";
import { isListStyle, isVendorPage, vendorBrand, type VendorBrand } from "@/lib/domains";
import { buildFixes, competitorPages, outreachTargets, VENDOR_LIST_NOTE } from "@/lib/analysis/recommendations";
import { computeMetrics } from "@/lib/analysis/scoring";
import { cleanStoredReport, reconcileSummary, splitStoredOutreach } from "@/lib/analysis/stored-cleanup";

// Brands as the live /sample stores them: tracked competitors with real domains, discovered ones with guessed ".com" domains.
const brands: VendorBrand[] = [
  { name: "Builder.io", domain: "builder.io", key: "builder-io" },
  { name: "Lovable", domain: "lovable.dev", key: "lovable" },
  { name: "Bolt", domain: "bolt.new", key: "bolt" },
  { name: "Bubble", domain: "bubble.io", key: "bubble" },
  { name: "Replit", domain: "replit.com", key: "replit" },
  { name: "FlutterFlow", domain: "flutterflow.com", key: "flutterflow" },
  { name: "Softr", domain: "softr.com", key: "softr" },
  { name: "GoodBarber", domain: "goodbarber.com", key: "goodbarber" },
];

// The live /sample's top cited pages (title, domain, type as classified then, citations).
const rows = [
  { url: "https://v0.app/", title: "Visit v0", domain: "v0.app", type: "other", count: 39 },
  { url: "https://www.goodbarber.com/blog/best-ai-app-builders/", title: "Best AI App Builders in 2026: 10 Tools Compared - GoodBarber", domain: "goodbarber.com", type: "listicle", count: 32 },
  { url: "https://www.flutterflow.io/", title: "FlutterFlow website", domain: "flutterflow.io", type: "other", count: 31 },
  { url: "https://base44.com/", title: "Turn an Idea Into a Working App or Website with AI | Base44", domain: "base44.com", type: "other", count: 28 },
  { url: "https://www.softr.io/", title: "Visit Softr", domain: "softr.io", type: "listicle", count: 18 },
  { url: "https://zapier.com/blog/best-no-code-app-builder/", title: "The 5 Best No-Code App Builders in 2027 - Zapier", domain: "zapier.com", type: "listicle", count: 17 },
  { url: "https://www.appinstitute.com/best-ai-app-builders/", title: "Best AI app builders 2026: 10 tools compared", domain: "appinstitute.com", type: "listicle", count: 16 },
  { url: "https://www.weweb.io/", title: "WeWeb", domain: "weweb.io", type: "other", count: 16 },
  { url: "https://www.glideapps.com/", title: "Glide website", domain: "glideapps.com", type: "other", count: 14 },
  { url: "https://www.softr.io/blog/best-no-code-app-builders", title: "10 best no-code AI app builders in 2026 (Tested)", domain: "softr.io", type: "listicle", count: 12 },
  { url: "https://www.techradar.com/pro/lovable-review", title: "Lovable no-code app review", domain: "techradar.com", type: "listicle", count: 10 },
  { url: "https://supabase.com/", title: "Website", domain: "supabase.com", type: "other", count: 10 },
  { url: "https://base44.com/ai-app-builder", title: "AI App Builder - Create An App For Free In Minutes | Base44", domain: "base44.com", type: "other", count: 10 },
  { url: "https://cursor.com/", title: "Website", domain: "cursor.com", type: "other", count: 9 },
  { url: "https://en.wikipedia.org/wiki/Replit", title: "Replit - Wikipedia", domain: "wikipedia.org", type: "wikipedia", count: 8 },
  { url: "https://www.g2.com/products/bubble/reviews", title: "Bubble Reviews 2026", domain: "g2.com", type: "review", count: 7 },
  { url: "https://www.g2.com/categories/no-code-development-platforms", title: "Best No-Code Development Platforms", domain: "g2.com", type: "review", count: 6 },
  { url: "https://www.reddit.com/r/nocode/comments/abc/best_ai_app_builder/", title: "Best AI app builder?", domain: "reddit.com", type: "reddit", count: 5 },
];
const topUrls = rows.map((r) => ({ url: r.url, title: r.title, count: r.count, engines: ["chatgpt_app"], type: r.type as never, domain: r.domain }));
const metrics = {
  ...computeMetrics([], ["chatgpt_app"], [{ key: "target", name: "ProjectAAL", domain: "projectaal.com", isTarget: true }, ...brands.map((b) => ({ key: b.key!, name: b.name, domain: b.domain! }))], 1),
};
metrics.sources = { ...metrics.sources, topUrls };

const byUrl = (u: string) => rows.find((r) => r.url === u)!;

describe("vendorBrand / isVendorPage", () => {
  it("flags vendor homepages from the sample", () => {
    expect(vendorBrand(byUrl("https://v0.app/"), brands)).toBe("v0");
    expect(vendorBrand(byUrl("https://www.flutterflow.io/"), brands)).toBe("FlutterFlow"); // label ↔ brand, guessed domain was .com
    expect(vendorBrand(byUrl("https://www.softr.io/"), brands)).toBe("Softr");
    expect(vendorBrand(byUrl("https://base44.com/"), brands)).toBe("Base44"); // "tagline | Base44"
    expect(vendorBrand(byUrl("https://www.weweb.io/"), brands)).toBe("WeWeb");
    expect(vendorBrand(byUrl("https://www.glideapps.com/"), brands)).toBe("Glide");
    expect(isVendorPage(byUrl("https://supabase.com/"), brands)).toBe(true);
    expect(isVendorPage(byUrl("https://cursor.com/"), brands)).toBe(true);
  });
  it("flags a single competitor's Wikipedia article and G2 product page, not G2's category list", () => {
    expect(vendorBrand(byUrl("https://en.wikipedia.org/wiki/Replit"), brands)).toBe("Replit");
    expect(vendorBrand(byUrl("https://www.g2.com/products/bubble/reviews"), brands)).toBe("Bubble");
    expect(isVendorPage(byUrl("https://www.g2.com/categories/no-code-development-platforms"), brands)).toBe(false);
  });
  it("leaves independent pages alone", () => {
    expect(isVendorPage(byUrl("https://zapier.com/blog/best-no-code-app-builder/"), brands)).toBe(false);
    expect(isVendorPage(byUrl("https://www.appinstitute.com/best-ai-app-builders/"), brands)).toBe(false);
    expect(isVendorPage(byUrl("https://www.techradar.com/pro/lovable-review"), brands)).toBe(false);
    expect(isVendorPage(byUrl("https://www.reddit.com/r/nocode/comments/abc/best_ai_app_builder/"), brands)).toBe(false);
  });
  it("matches subdomains of a tracked competitor's domain", () => {
    expect(vendorBrand({ url: "https://docs.lovable.dev/intro", title: "Intro", type: "other" }, brands)).toBe("Lovable");
  });
  it("knows list-style titles and URLs", () => {
    expect(isListStyle({ url: "https://x.com/blog/best-crm", title: "CRM guide" })).toBe(true);
    expect(isListStyle({ url: "https://x.com/", title: "Visit X" })).toBe(false);
  });
});

describe("outreachTargets / competitorPages on the sample rows", () => {
  const outreach = outreachTargets(metrics, {}, "target", brands);
  const comp = competitorPages(topUrls, brands);
  const outDomains = outreach.map((o) => o.domain);

  it("moves v0, Softr, FlutterFlow, Base44, Supabase and Cursor to competitor pages", () => {
    for (const d of ["v0.app", "flutterflow.io", "base44.com", "supabase.com", "cursor.com", "weweb.io", "glideapps.com"]) {
      expect(outDomains).not.toContain(d);
      expect(comp.map((c) => c.domain)).toContain(d);
    }
    expect(outreach.find((o) => o.url === "https://www.softr.io/")).toBeUndefined();
    expect(comp.find((c) => c.url === "https://www.softr.io/")?.brand).toBe("Softr");
    expect(comp.length).toBeLessThanOrEqual(10);
    expect(comp[0]).toMatchObject({ url: "https://v0.app/", brand: "v0", citations: 39 });
  });
  it("keeps Zapier's list in outreach with 'Pitch inclusion' and no note", () => {
    const z = outreach.find((o) => o.domain === "zapier.com");
    expect(z).toMatchObject({ action: "Pitch inclusion" });
    expect(z?.note).toBeUndefined();
  });
  it("keeps a vendor's own best-of list, flagged as low odds and after the independent pages", () => {
    const gb = outreach.find((o) => o.domain === "goodbarber.com");
    const softrList = outreach.find((o) => o.url.includes("softr.io/blog"));
    expect(gb?.note).toBe(VENDOR_LIST_NOTE);
    expect(softrList?.note).toBe(VENDOR_LIST_NOTE);
    const firstNoted = outreach.findIndex((o) => o.note);
    expect(outreach.slice(firstNoted).every((o) => o.note)).toBe(true);
  });
  it("counts only independent lists in the 'best of' fix, with the right plural", () => {
    const site = { tech: [], pages: [], urlInventory: { hasPricing: true, hasFaq: true, hasCompare: true, hasAlternatives: true, hasCaseStudies: true, hasBlog: true, hasAbout: true, total: 10 }, profile: { category: "AI app builder", isLocalBusiness: false } } as never;
    const fixes = buildFixes({ metrics, site, brandName: "ProjectAAL", topCompetitor: "Builder.io", outreach, factErrors: 0, branded: { sentiment: null } });
    const lf = fixes.find((f) => f.id === "listicle-gap")!;
    // Zapier, AppInstitute, TechRadar (GoodBarber's and Softr's own lists are not counted)
    expect(lf.title).toBe("Get onto the 3 “best of” lists AI reads");
    const one = buildFixes({ metrics, site, brandName: "ProjectAAL", outreach: outreach.filter((o) => o.domain === "zapier.com"), factErrors: 0, branded: { sentiment: null } });
    expect(one.find((f) => f.id === "listicle-gap")?.why).toContain("1 comparison/listicle page that mentions competitors");
  });
});

describe("stored reports (toView cleanup)", () => {
  // What the live sample stored: the old outreach list, with vendor homepages.
  const oldOutreach = rows
    .filter((r) => !["wikipedia", "review", "reddit"].includes(r.type))
    .map((r) => ({ url: r.url, title: r.title, type: r.type, domain: r.domain, citations: r.count, engines: ["chatgpt_app"], competitorsMentioned: ["lovable"], action: r.type === "listicle" ? "Pitch inclusion" : "Ask to be included" }));
  const stored = { ...metrics, outreach: oldOutreach, factErrors: [], quotes: { aboutYou: [], insteadOfYou: [] }, site: { brandName: "ProjectAAL" } };

  it("splits the stored outreach the same way", () => {
    const { outreach, moved } = splitStoredOutreach(oldOutreach, brands);
    expect(moved.map((m) => m.domain)).toEqual(expect.arrayContaining(["v0.app", "softr.io", "flutterflow.io", "base44.com", "supabase.com", "cursor.com"]));
    expect(outreach.map((o) => o.domain)).toContain("zapier.com");
  });
  it("derives competitorPages, fixes the 'best of' count and drops the pitch to Softr's homepage", () => {
    const fixes = [{ id: "listicle-gap", tier: "A", title: "Get onto the 9 “best of” lists AI reads", why: "", how: "", impact: "High", effort: "Medium", phase: 60, evidence: [] }] as never;
    const fixkit = { pitchEmails: [{ to: "Softr: Visit Softr", subject: "s", body: "b" }, { to: "The 5 Best No-Code App Builders in 2027 - Zapier", subject: "s", body: "b" }] };
    const out = cleanStoredReport({ metrics: stored, fixes, fixkit, summary: { headline: "h", summary: "The main fixes are to get onto the 9 “best of” lists AI reads, and close the gap." } });
    expect(out.metrics.competitorPages!.map((c) => c.brand)).toEqual(expect.arrayContaining(["v0", "Softr", "FlutterFlow"]));
    expect(out.metrics.outreach.map((o) => o.domain)).not.toContain("v0.app");
    expect(out.fixes[0].title).toBe("Get onto the 3 “best of” lists AI reads");
    expect(out.fixkit!.pitchEmails!.map((p) => p.to)).toEqual(["The 5 Best No-Code App Builders in 2027 - Zapier"]);
    expect(out.summary.summary).toContain("the 3 “best of” lists");
  });
  it("recounts the outreach pages in a stored summary", () => {
    const t = "We found 20 frequently cited pages that mention competitors but not you.";
    expect(reconcileSummary(t, { pages: [20, 14] })).toBe("We found 14 frequently cited pages that mention competitors but not you.");
    expect(reconcileSummary(t, { pages: [20, 1] })).toBe("We found 1 frequently cited page that mentions competitors but not you.");
  });
  it("leaves new reports (competitorPages stored) untouched", () => {
    const fresh = { ...stored, competitorPages: [] };
    const out = cleanStoredReport({ metrics: fresh, fixes: [], fixkit: null, summary: { headline: "", summary: "" } });
    expect(out.metrics.outreach).toBe(fresh.outreach);
  });
});

describe("an independent site's homepage never makes its articles competitor pages", () => {
  const ih = [
    { url: "https://www.indiehackers.com/", title: "Indie Hackers | Work together to build profitable online businesses", domain: "indiehackers.com" },
    { url: "https://www.indiehackers.com/post/how-i-built-my-app-with-ai-abc123", title: "How I built my app with AI in a weekend", domain: "indiehackers.com" },
    { url: "https://www.producthunt.com/", title: "Product Hunt | The place to discover your next favorite thing", domain: "producthunt.com" },
    { url: "https://www.makerlog.com/", title: "Makerlog | Ship with your community", domain: "makerlog.com" },
  ];
  it("reads a self-titled homepage as a vendor only for that page, and never a platform's", () => {
    expect(vendorBrand({ ...ih[0], type: "other" }, brands)).toBeNull(); // a community, listed as a platform
    expect(vendorBrand({ ...ih[2], type: "review" }, brands)).toBeNull();
    expect(vendorBrand({ ...ih[2] }, brands)).toBeNull();
    // An untracked self-titled homepage: a vendor page for the outreach split, but not a known brand.
    expect(vendorBrand({ ...ih[3], type: "other" }, brands)).toBe("Makerlog");
    expect(vendorBrand({ ...ih[3], type: "other" }, brands, { knownOnly: true })).toBeNull();
    expect(vendorBrand({ url: "https://www.makerlog.com/p/some-post", title: "Some post", type: "other" }, brands)).toBeNull();
  });
  it("types each cited URL on its own (homepage first, then the article)", () => {
    const answer = (cits: { url: string; title: string; domain: string; type: "competitor" | "other" }[]) =>
      ({ engine: "chatgpt_app", promptId: "p1", run: 0, ok: true, noResult: false, brandsInOrder: [], recommended: [], sentiment: {}, quotes: {}, targetCited: false, citations: cits }) as never;
    const m = computeMetrics(
      [answer([{ ...ih[3], type: "competitor" }]), answer([{ url: "https://www.makerlog.com/p/how-we-picked-an-ai-app-builder", title: "How we picked an AI app builder", domain: "makerlog.com", type: "other" }])],
      ["chatgpt_app"],
      [{ key: "target", name: "ProjectAAL", domain: "projectaal.com", isTarget: true }],
      1,
    );
    const article = m.sources.topUrls.find((u) => u.url.includes("/p/"))!;
    expect(article.type).toBe("other");
    expect(m.sources.topDomains.find((d) => d.domain === "makerlog.com")!.type).toBe("other"); // tie: not "competitor"
    const withArticle = { ...m, sources: { ...m.sources, topUrls: m.sources.topUrls } };
    const outreach = outreachTargets(withArticle, {}, "target", brands);
    expect(outreach.map((o) => o.url)).toContain(article.url);
    expect(competitorPages(m.sources.topUrls, brands).map((c) => c.url)).not.toContain(article.url);
  });
  it("a stored 'competitor' type alone (older reports typed a whole domain) doesn't move an independent article", () => {
    const stale = { url: ih[1].url, title: ih[1].title, type: "competitor" as const, domain: ih[1].domain, count: 5, engines: ["chatgpt_app"] };
    expect(competitorPages([stale], brands)).toEqual([]);
    const { outreach } = splitStoredOutreach([{ ...stale, citations: 5, competitorsMentioned: [], action: "Ask to be included" }], brands);
    expect(outreach.map((o) => o.url)).toEqual([ih[1].url]);
  });
});

describe("pitch drafts removed at view time", () => {
  it("keeps the pitch to an independent list when a moved vendor homepage is titled 'Website'", () => {
    const outreach = [
      { url: "https://supabase.com/", title: "Website", type: "other", domain: "supabase.com", citations: 10, engines: ["chatgpt_app"], competitorsMentioned: [], action: "Ask to be included" },
      { url: "https://www.websiteplanet.com/blog/best-no-code-app-builders/", title: "Best no-code app builders", type: "listicle", domain: "websiteplanet.com", citations: 8, engines: ["chatgpt_app"], competitorsMentioned: ["lovable"], action: "Pitch inclusion" },
    ];
    const stored = { ...metrics, outreach, factErrors: [], quotes: { aboutYou: [], insteadOfYou: [] }, site: { brandName: "ProjectAAL" } };
    const fixkit = { pitchEmails: [{ to: "Website Planet: Best no-code app builders", subject: "s", body: "b" }, { to: "Supabase: Website", subject: "s", body: "b" }] };
    const out = cleanStoredReport({ metrics: stored, fixes: [], fixkit, summary: { headline: "h", summary: "s" } });
    expect(out.metrics.outreach.map((o) => o.domain)).toEqual(["websiteplanet.com"]);
    expect(out.fixkit!.pitchEmails!.map((p) => p.to)).toEqual(["Website Planet: Best no-code app builders"]);
  });
});
