import { describe, expect, it } from "vitest";
import { TIERS } from "@/lib/pipeline/presets";
import { csvCell, profitSummary, toCsv } from "@/lib/export";

describe("pricing tiers", () => {
  it("agency packs cost less per report than a retail Snapshot", () => {
    for (const t of [TIERS.agency3, TIERS.agency10, TIERS.agency25]) expect(t.priceCents / t.credits).toBeLessThan(TIERS.snapshot.priceCents);
  });
  it("prices the done-for-you tier at $490 and the 10-pack at $399", () => {
    expect(TIERS.dfy.priceCents).toBe(49000);
    expect(TIERS.agency10.priceCents).toBe(39900);
    expect(TIERS.agency3.priceCents).toBe(12900);
  });
});

describe("judges' export", () => {
  it("computes profit with the Hackmas formula (live mode only)", () => {
    const orders = [
      { status: "paid", livemode: true, amountCents: 9900, refundedCents: 0, stripeFeeCents: 317 },
      { status: "refunded", livemode: true, amountCents: 4900, refundedCents: 4900, stripeFeeCents: 172 },
      { status: "paid", livemode: false, amountCents: 49000, refundedCents: 0, stripeFeeCents: 0 },
      { status: "pending", livemode: true, amountCents: 9900, refundedCents: 0, stripeFeeCents: null },
    ];
    const costs = [
      { category: "direct_product", costUsd: "12.5" },
      { category: "marketing", costUsd: 2.97 },
      { category: "fixed", costUsd: 20 },
    ];
    const s = profitSummary(orders, costs);
    expect(s.gross).toBe(14800);
    expect(s.refunds).toBe(4900);
    expect(s.fees).toBe(489);
    expect(s.direct).toBe(1250);
    expect(s.marketing).toBe(297);
    expect(s.profit).toBe(14800 - 4900 - 489 - 1250 - 297);
    expect(s.paidOrders).toBe(1);
  });
  it("writes safe CSV (quotes, newlines, formula injection)", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-44.10")).toBe("-44.10");
    expect(csvCell("-cmd")).toBe("'-cmd");
    expect(toCsv(["x"], [["line\nbreak"]])).toBe('x\n"line\nbreak"\n');
  });
});

describe("one honest offer description", () => {
  it("matches what the Pro and Snapshot runs really do", async () => {
    const { OFFER } = await import("@/lib/offer-copy");
    const { PRESETS, WEB_ANSWER_MAX_PROMPTS } = await import("@/lib/pipeline/presets");
    const pro = PRESETS.pro.runs;
    expect(OFFER.pro).toContain(`${PRESETS.pro.promptCount} questions`);
    expect([pro.chatgpt_app, pro.gemini_app, pro.perplexity_api]).toEqual([3, 3, 3]);
    expect(OFFER.pro).toContain("(ChatGPT, Gemini and Perplexity asked 3×)");
    expect(pro.web_answer).toBe(1);
    expect(OFFER.pro).toContain(`live web answers on your top ${WEB_ANSWER_MAX_PROMPTS}`);
    for (const e of ["claude_api", "google_aio"] as const) expect(pro[e]).toBe(1);
    const snap = PRESETS.snapshot.runs;
    expect(OFFER.snapshot).toContain(`${PRESETS.snapshot.promptCount} questions`);
    expect([snap.chatgpt_app, snap.gemini_app, snap.perplexity_api, snap.claude_api, snap.google_aio]).toEqual([2, 2, 1, 1, 1]);
    expect(OFFER.snapshot).toContain("(ChatGPT and Gemini asked 2×)");
    expect(OFFER.free).toContain(`${PRESETS.teaser.promptCount} buyer questions`);
    // Not true until every number in the report links to its answers.
    expect(Object.values(OFFER).join(" ")).not.toMatch(/every number links/i);
  });
  it("no page this stream owns still claims a 6th engine", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const files = ["components/CheckoutFlow.tsx", "components/PricingCards.tsx", "app/pricing/page.tsx", "app/t/[id]/page.tsx", "app/page.tsx", "app/about/page.tsx", "lib/offer-copy.ts"];
    for (const f of files) {
      const src = readFileSync(join(process.cwd(), f), "utf8");
      expect(src, f).not.toMatch(/\b(6|six)(th)? (AI )?engines?\b/i);
    }
  });
});
