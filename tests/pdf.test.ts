import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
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

  it("renders the new evidence fields, branded questions and answer stats", async () => {
    const v = view();
    const m = v.metrics as never as Record<string, unknown>;
    const withNew = view({
      metrics: {
        ...v.metrics,
        prompts: [
          ...v.metrics.prompts,
          { id: "p2", text: "Is Us any good?", intent: "branded", winner: "Us", winnerIsTarget: true, perEngine: { chatgpt_app: { mentioned: 1, total: 1, noResult: 0 } } },
        ],
        outreach: [{ ...(m.outreach as object[])[0], note: "Vendor's own list: low odds" }],
        factErrors: [{ claim: "Us costs $99/month.", truth: "Pricing starts at $29/month.", engine: "chatgpt_app", sourceUrl: null, siteQuote: "Plans start at $29 per month.", siteUrl: "https://us.com/pricing" }],
        unconfirmedClaims: [{ claim: "Us has a mobile app.", engine: "claude_api" }],
        competitorPages: [{ url: "https://rival.com", title: "Visit Rival", domain: "rival.com", brand: "Rival", citations: 171, engines: ["claude_api", "chatgpt_app"] }],
        fixkitPending: true,
      } as never,
    });
    const stats = { branded: { chatgpt_app: { answers: 1, mentions: { target: 1 }, recs: {} } }, unbranded: { chatgpt_app: { answers: 1, mentions: { rival: 1 }, recs: { rival: 1 } } } };
    const pdf = await renderReportPdf(withNew, { links: { report: "https://www.whythem.dev/r/r1?s=x", answers: "https://www.whythem.dev/r/r1/answers?s=x" }, stats });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  }, 30_000);

  it("renders the before/after for a re-run and for a Snapshot upgrade, with the Start here box", async () => {
    const before = view({ id: "r0", score: 30, completedAt: new Date("2026-11-20"), kind: "snapshot" });
    const nowPrompts = [
      { id: "p1", text: "Best CRM for a small team?", intent: "recommendation", winner: "Us", winnerIsTarget: true, perEngine: { chatgpt_app: { mentioned: 3, total: 3, noResult: 0 } } },
      { id: "p9", text: "A question only Pro asks with a very long text that goes on and on about teams, budgets, integrations and support needs?", intent: "comparison", winner: null, winnerIsTarget: false, perEngine: { chatgpt_app: { mentioned: 0, total: 3, noResult: 0 } } },
    ];
    const now = view({ metrics: { ...view().metrics, prompts: nowPrompts } as never });
    for (const prev of [before, { ...before, kind: "pro" }]) {
      const pdf = await renderReportPdf(now, { links: { report: "https://www.whythem.dev/r/r1?s=x", plan: "https://www.whythem.dev/p/r1?s=x" }, previous: prev });
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    }
  }, 30_000);

  // Page text needs poppler's pdftotext (react-pdf subsets and encodes its fonts); skipped where it isn't installed.
  const hasPdftotext = (() => {
    try {
      execFileSync("pdftotext", ["-v"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();
  const pageText = (pdf: Buffer, page: number) => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "whythem-pdf-")), "r.pdf");
    writeFileSync(file, pdf);
    return execFileSync("pdftotext", ["-f", String(page), "-l", String(page), "-layout", file, "-"]).toString();
  };

  it.skipIf(!hasPdftotext)("keeps the Start here box on page 1 when a before/after fills the top of it", async () => {
    // A full before/after: several engines, own-site citations and 5 + 5 questions that moved.
    const engines = ["chatgpt_app", "claude_api", "gemini_api", "perplexity_api"];
    const qText = (i: number) => `Which CRM should a ${i}-person agency with a tight budget and lots of client work pick in 2027, and why?`;
    const prompts = (mentioned: (i: number) => number) =>
      Array.from({ length: 12 }, (_, i) => ({
        id: `q${i}`, text: qText(i), intent: "recommendation", winner: null, winnerIsTarget: false,
        perEngine: Object.fromEntries(engines.map((e) => [e, { mentioned: mentioned(i), total: 3, noResult: 0 }])),
      }));
    const base = view().metrics;
    const before = view({ id: "r0", score: 30, completedAt: new Date("2026-11-20"), metrics: { ...base, prompts: prompts((i) => (i < 6 ? 0 : 3)) } as never });
    const now = view({ metrics: { ...base, prompts: prompts((i) => (i < 6 ? 3 : 0)) } as never });
    for (const prev of [before, { ...before, kind: "snapshot" as const }]) {
      const pdf = await renderReportPdf(now, { links: { report: "https://www.whythem.dev/r/r1?t=x", plan: "https://www.whythem.dev/p/r1?t=x" }, previous: prev });
      // Eyebrows are letter-spaced capitals ("S TA R T H E R E"): compare without spaces or case.
      const p1 = pageText(pdf, 1).replace(/\s+/g, "").toLowerCase();
      expect(p1).toContain(prev.kind === "snapshot" ? "sinceyoursnapshot" : "re-run");
      expect(p1).toContain("overall:noclearchangeyet");
      expect(p1).toContain("starthere");
      expect(p1).toContain("getontoyoutubecomparisons");
      expect(p1.indexOf("starthere")).toBeLessThan(p1.indexOf("nowmentionedmore"));
    }
  }, 60_000);
});
