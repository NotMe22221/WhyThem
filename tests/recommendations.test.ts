import { describe, expect, it } from "vitest";
import { buildFixes } from "@/lib/analysis/recommendations";
import { computeMetrics, type ExtractedAnswer } from "@/lib/analysis/scoring";

const brands = [
  { key: "target", name: "Us", domain: "us.com", isTarget: true },
  { key: "rival", name: "Rival", domain: "rival.com" },
];
const ans = (engine: string, promptId: string, inOrder: string[]): ExtractedAnswer => ({
  engine,
  promptId,
  run: 1,
  ok: true,
  noResult: false,
  brandsInOrder: inOrder,
  recommended: inOrder,
  sentiment: {},
  quotes: {},
  targetCited: false,
  citations: [{ url: "https://www.youtube.com/watch?v=x", domain: "youtube.com", type: "youtube" }],
});

function site(over: Partial<{ isLocalBusiness: boolean }> = {}) {
  return {
    tech: [],
    pages: [],
    urlInventory: { hasPricing: true, hasFaq: true, hasCompare: true, hasAlternatives: true, hasCaseStudies: true, hasBlog: true, hasAbout: true, total: 10 },
    profile: { category: "CRM software", isLocalBusiness: false, ...over },
  } as never;
}

describe("buildFixes (Dec 2026 evidence)", () => {
  const m = computeMetrics([ans("chatgpt_app", "p1", ["rival"]), ans("chatgpt_app", "p2", ["rival"]), ans("chatgpt_app", "p3", ["target", "rival"]), ans("chatgpt_app", "p4", ["rival"])], ["chatgpt_app"], brands, 1);
  const fixes = buildFixes({ metrics: m, site: site(), brandName: "Us", topCompetitor: "Rival", outreach: [], factErrors: 0, branded: { sentiment: null } });
  const ids = fixes.map((f) => f.id);

  it("recommends YouTube coverage as a high-impact fix", () => {
    const yt = fixes.find((f) => f.id === "youtube");
    expect(yt?.impact).toBe("High");
    expect(yt?.evidence).toContain("ahrefs-brand-corr");
  });
  it("suggests Bing indexing when ChatGPT rarely mentions the brand", () => {
    expect(ids).toContain("bing");
  });
  it("never ranks optional hygiene above earned coverage", () => {
    const iYt = ids.indexOf("youtube");
    for (const opt of ["schema", "llms-txt", "stats-quotes"]) if (ids.includes(opt)) expect(ids.indexOf(opt)).toBeGreaterThan(iYt);
  });
});
