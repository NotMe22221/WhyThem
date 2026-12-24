import { describe, expect, it } from "vitest";
import { seedUpgradePrompts } from "@/app/api/draft/seed";
import { compareRuns } from "@/lib/compare";
import { intentMix } from "@/lib/pipeline/prompts";

const INTENTS = ["recommendation", "comparison", "pricing", "problem", "branded"];
const snapshot = Array.from({ length: 30 }, (_, i) => ({ text: `Snapshot question ${i + 1}?`, intent: INTENTS[i % 5] }));

describe("Snapshot to Pro question seed", () => {
  it("keeps all 30 Snapshot questions first, in order with their intents, and reaches 50", () => {
    // The fresh Pro set repeats some Snapshot questions with other casing/punctuation: those don't count twice.
    const prepared = [
      { text: "snapshot question 3", intent: "pricing" },
      { text: "SNAPSHOT QUESTION 7?!", intent: "problem" },
      ...Array.from({ length: 50 }, (_, i) => ({ text: `Pro question ${i + 1}?`, intent: "recommendation" })),
    ];
    const out = seedUpgradePrompts(snapshot, prepared, 50);
    expect(out).toHaveLength(50);
    expect(out.slice(0, 30)).toEqual(snapshot);
    expect(out.slice(30).map((p) => p.text)).toEqual(Array.from({ length: 20 }, (_, i) => `Pro question ${i + 1}?`));
    expect(new Set(out.map((p) => p.text.toLowerCase())).size).toBe(50);
  });

  it("so the before/after compares on all 30 Snapshot questions", () => {
    const pe = { chatgpt_app: { mentioned: 1, total: 2 } };
    const before = { metrics: { prompts: snapshot.map((p) => ({ ...p, perEngine: pe })) } };
    const out = seedUpgradePrompts(snapshot, Array.from({ length: 50 }, (_, i) => ({ text: `Pro question ${i}`, intent: "problem" })), 50);
    const now = { metrics: { prompts: out.map((p) => ({ ...p, perEngine: { chatgpt_app: { mentioned: 2, total: 3 } } })) } };
    expect(compareRuns(before, now).questions).toBe(30);
  });

  it("tops up to the same intent mix a direct Pro gets, though the model returns its questions grouped by intent", () => {
    const pro = intentMix(50);
    const grouped = (mix: Record<string, number>, tag: string) =>
      Object.entries(mix).flatMap(([intent, k]) => Array.from({ length: k }, (_, i) => ({ text: `${tag} ${intent} question ${i + 1}?`, intent })));
    const count = (qs: { intent: string }[]) => Object.fromEntries(Object.keys(pro).map((k) => [k, qs.filter((q) => q.intent === k).length]));
    // A real Snapshot (intentMix(30), grouped) and a test Snapshot with 6 of each intent.
    for (const snap of [grouped(intentMix(30), "Snapshot"), snapshot]) {
      const out = seedUpgradePrompts(snap, grouped(pro, "Pro"), 50, pro);
      expect(out).toHaveLength(50);
      expect(out.slice(0, snap.length)).toEqual(snap);
      const got = count(out);
      for (const k of Object.keys(pro)) expect(Math.abs(got[k] - pro[k as keyof typeof pro]), k).toBeLessThanOrEqual(1);
    }
    // When the prepared set lacks an intent, the open slots still fill in order.
    expect(seedUpgradePrompts(snapshot, grouped({ recommendation: 30 }, "Pro"), 50, pro)).toHaveLength(50);
  });

  it("never exceeds the Pro count and copes with a short prepared set", () => {
    expect(seedUpgradePrompts(snapshot, [], 50)).toHaveLength(30);
    expect(seedUpgradePrompts([...snapshot, ...snapshot], [], 20)).toHaveLength(20);
  });
});

describe("'Since your Snapshot' wording (contract 4)", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { Changes } = await import("@/components/report/Changes");
  type View = import("@/lib/view").ViewReport;
  const view = (kind: string, prompts: { text: string; m: number; n: number }[], over: Partial<View> = {}): View =>
    ({
      id: `r-${kind}`,
      kind,
      domain: "acme.com",
      demo: false,
      score: 40,
      createdAt: new Date("2026-11-20T12:00:00Z"),
      completedAt: new Date("2026-11-20T12:00:00Z"),
      metrics: {
        site: { brandName: "Acme" },
        prompts: prompts.map((p, i) => ({ id: `p${i}`, text: p.text, intent: "recommendation", winner: null, winnerIsTarget: false, perEngine: { chatgpt_app: { mentioned: p.m, total: p.n, noResult: 0 } } })),
        engines: {},
      },
      fixes: [{ id: "faq", tier: "C", title: "Answer questions", why: "w", how: "h", impact: "High", effort: "Small", phase: 30, evidence: [] }],
      fixkit: null,
      planState: { "fix:faq": true },
      tech: [],
      summary: { headline: "", summary: "" },
      whiteLabel: null,
      competitors: [],
      ...over,
    }) as never;
  const qs = snapshot.map((p) => ({ text: p.text, m: 1, n: 2 }));
  const html = (before: View, now: View, isOwner = true) =>
    renderToStaticMarkup(createElement(Changes, { before, now, isOwner, shareUrl: "https://x.test/r/1?s=a" })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("a Pro Report upgraded from a Snapshot says so, with no re-run wording or plan carry-over", () => {
    const out = html(view("snapshot", qs), view("pro", [...qs.map((q) => ({ ...q, m: 2, n: 3 })), { text: "Extra Pro question?", m: 0, n: 3 }], { completedAt: new Date("2026-12-24T12:00:00Z") }));
    expect(out).toContain("Since your Snapshot");
    expect(out).toContain("What changed since your November 20 Snapshot");
    expect(out).toContain("Compared on the 30 questions both reports asked, on the 1 engine both ran.");
    expect(out).not.toMatch(/re-?run|ticked off/i);
    expect(out).toContain("Copy a summary to share");
  });

  it("a re-run keeps its wording; a shared (?s=) viewer gets the verdict without owner-only copy", () => {
    const before = view("pro", qs);
    const now = view("pro", qs, { completedAt: new Date("2026-12-24T12:00:00Z") });
    const owner = html(before, now);
    expect(owner).toContain("Re-run");
    expect(owner).toContain("You ticked off 1 task");
    const shared = html(before, now, false);
    expect(shared).toContain("Overall: no clear change yet.");
    expect(shared).not.toMatch(/ticked off|Copy a summary/);
  });
});
