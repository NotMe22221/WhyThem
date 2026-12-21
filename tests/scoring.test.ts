import { describe, expect, it } from "vitest";
import { computeMetrics, gradeFor, wilson, type ExtractedAnswer } from "@/lib/analysis/scoring";

const brands = [
  { key: "target", name: "Us", domain: "us.com", isTarget: true },
  { key: "rival", name: "Rival", domain: "rival.com" },
];

function ans(engine: string, promptId: string, inOrder: string[], extra: Partial<ExtractedAnswer> = {}): ExtractedAnswer {
  return {
    engine,
    promptId,
    run: 1,
    ok: true,
    noResult: false,
    brandsInOrder: inOrder,
    recommended: inOrder,
    sentiment: Object.fromEntries(inOrder.map((k) => [k, 0.5])),
    quotes: {},
    targetCited: false,
    citations: [],
    ...extra,
  };
}

describe("wilson", () => {
  it("returns a sensible interval", () => {
    const [lo, hi] = wilson(5, 10);
    expect(lo).toBeGreaterThan(0.2);
    expect(hi).toBeLessThan(0.8);
    expect(wilson(0, 0)).toEqual([0, 0]);
  });
});

describe("computeMetrics", () => {
  const answers = [
    ans("a", "p1", ["rival", "target"]),
    ans("a", "p2", ["rival"]),
    ans("b", "p1", ["target"]),
    ans("b", "p2", ["rival"]),
    ans("b", "p3", [], { noResult: true }),
  ];
  const m = computeMetrics(answers, ["a", "b"], brands, 0.5);

  it("computes mention rate excluding no-result answers", () => {
    expect(m.overall.mentionRate).toBeCloseTo(0.5);
    expect(m.engines.b.answers).toBe(2);
  });

  it("ranks the leader first and computes share of voice", () => {
    expect(m.brands[0].key).toBe("rival");
    const sum = m.brands.reduce((s, b) => s + b.sov, 0);
    expect(sum).toBeCloseTo(1);
  });

  it("produces a bounded score with a grade", () => {
    expect(m.score).toBeGreaterThanOrEqual(0);
    expect(m.score).toBeLessThanOrEqual(100);
    expect(m.grade).toBe(gradeFor(m.score));
  });

  it("scores zero mentions as invisible", () => {
    const z = computeMetrics([ans("a", "p1", ["rival"]), ans("a", "p2", ["rival"])], ["a"], brands, 0);
    expect(z.score).toBeLessThan(20);
  });
});
