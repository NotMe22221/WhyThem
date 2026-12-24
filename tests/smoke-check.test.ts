import { describe, expect, it } from "vitest";
import { publishProblems } from "@/lib/smoke-check";

const real = {
  status: "complete",
  demo: false,
  competitors: [{ domain: "peec.ai" }, { domain: "profound.com" }],
  engines: [
    { engine: "chatgpt_app", answers: 150, available: true, noResultCount: 0 },
    { engine: "google_aio", answers: 0, available: true, noResultCount: 50 }, // no overview shown: still real
  ],
  expectedEngines: ["chatgpt_app", "google_aio"],
};

describe("is a dogfooding report safe to publish", () => {
  it("passes a real run", () => {
    expect(publishProblems(real)).toEqual([]);
  });
  it("blocks demo answers, placeholder competitors, failed or missing engines", () => {
    expect(publishProblems({ ...real, demo: true }).join()).toMatch(/demo=true/);
    expect(publishProblems({ ...real, competitors: [{ domain: "northwind.example" }] }).join()).toMatch(/placeholders/);
    expect(publishProblems({ ...real, engines: [real.engines[0], { engine: "google_aio", answers: 0, available: false, noResultCount: 0 }] }).join()).toMatch(/google_aio failed/);
    expect(publishProblems({ ...real, expectedEngines: [...real.expectedEngines, "claude_api"] }).join()).toMatch(/claude_api did not run/);
    expect(publishProblems({ ...real, status: "failed" }).join()).toMatch(/not complete/);
  });
});
