import { describe, expect, it } from "vitest";
import { computeMetrics, type ExtractedAnswer } from "@/lib/analysis/scoring";
import { renderReportPdf } from "@/lib/pdf/report";
import type { ViewReport } from "@/lib/view";

const brands = [
  { key: "target", name: "Us", domain: "us.com", isTarget: true },
  { key: "rival", name: "Rival", domain: "rival.com" },
];
const ans = (engine: string, promptId: string, inOrder: string[]): ExtractedAnswer => ({
  engine, promptId, run: 1, ok: true, noResult: false, brandsInOrder: inOrder, recommended: inOrder, sentiment: {}, quotes: {}, targetCited: false,
  citations: [{ url: "https://www.g2.com/x", domain: "g2.com", type: "review" }],
});

function view(over: Partial<ViewReport> = {}): ViewReport {
  const base = computeMetrics([ans("chatgpt_app", "p1", ["rival"]), ans("chatgpt_app", "p2", ["target", "rival"]), ans("claude_api", "p1", ["rival"])], ["chatgpt_app", "claude_api"], brands, 1);
  return {
    id: "r1", kind: "pro", domain: "us.com", demo: false, score: 41, createdAt: new Date("2026-12-20"), completedAt: new Date("2026-12-20"),
    metrics: {
      ...base,
      prompts: [{ id: "p1", text: "Best CRM for a small team?", intent: "recommendation", winner: "Rival", winnerIsTarget: false, perEngine: { chatgpt_app: { mentioned: 0, total: 1, noResult: 0 } } }],
      // Emoji, CJK and odd symbols must not break rendering (the bundled font can't draw them; they're dropped).
      quotes: { aboutYou: [{ engine: "chatgpt_app", prompt: "Is Us any good? 🤔", quote: "Us is great ✓ 很好 for small teams", sentiment: 0.6 }], insteadOfYou: [] },
      factErrors: [],
      outreach: [{ url: "https://www.g2.com/x", title: "Best CRMs", domain: "g2.com", type: "review", citations: 3, engines: ["chatgpt_app"], competitorsMentioned: ["rival"], action: "Claim profile" }],
      site: { brandName: "Us", category: "CRM software", urlInventory: { hasPricing: true, total: 3 }, pages: [], usedContextDev: true },
      engineVia: { chatgpt_app: "chatgpt_app", claude_api: "claude_api" },
    } as never,
    fixes: [{ id: "youtube", tier: "A", title: "Get onto YouTube comparisons", why: "Cited often.", how: "Pitch two reviewers.\nThen post one video.", impact: "High", effort: "Medium", phase: 30, evidence: ["ahrefs-brand-corr"] }],
    fixkit: null, planState: {}, tech: [{ id: "gptbot", label: "ChatGPT crawler allowed", status: "pass", weight: 1, detail: "robots.txt allows it." }],
    summary: { headline: "AI recommends Rival 2x more often than you", summary: "Short summary." }, whiteLabel: null, competitors: [],
    ...over,
  };
}

describe("PDF report", () => {
  it("renders a real PDF", async () => {
    const pdf = await renderReportPdf(view(), { links: { report: "https://www.whythem.dev/r/r1?t=x" } });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(10_000);
  }, 30_000);

  it("renders white-label and Snapshot reports", async () => {
    const pdf = await renderReportPdf(view({ kind: "snapshot", whiteLabel: { agencyName: "Acme Agency", bookingUrl: "https://acme.example/book", showPoweredBy: false } }), { links: {} });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  }, 30_000);
});
