import { describe, expect, it } from "vitest";
import { pdfVersion } from "@/lib/pdf/version";

const base = {
  completedAt: new Date("2026-12-20T10:00:00Z"),
  whiteLabel: null,
  summary: { headline: "h", summary: "s" },
  metrics: { score: 40 },
  recommendations: [],
  fixkit: null,
};

describe("pdfVersion", () => {
  it("is stable for the same report", () => {
    expect(pdfVersion(base)).toBe(pdfVersion({ ...base, metrics: { score: 40 } }));
  });
  it("changes when the report is re-completed, re-branded or edited", () => {
    const v = pdfVersion(base);
    expect(pdfVersion({ ...base, completedAt: new Date("2026-12-21T10:00:00Z") })).not.toBe(v);
    expect(pdfVersion({ ...base, whiteLabel: { agencyName: "Acme Agency" } })).not.toBe(v);
    expect(pdfVersion({ ...base, summary: { headline: "h", summary: "edited" } })).not.toBe(v);
    expect(pdfVersion({ ...base, metrics: { score: 41 } })).not.toBe(v);
  });
});
