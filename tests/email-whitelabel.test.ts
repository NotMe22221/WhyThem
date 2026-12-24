import { describe, expect, it } from "vitest";
import { whiteLabelReadyEmail } from "@/lib/email";

const base = { domain: "client.com", name: "Client", url: "https://x/r/1?t=a", planUrl: "https://x/p/1?t=a", headline: "AI picks Rival", poweredBy: false };

describe("white-label report emails", () => {
  it("are signed by the agency and carry no WhyThem pricing, checkout or founder signature", () => {
    const m = whiteLabelReadyEmail({ ...base, kind: "teaser", agencyName: "Acme Digital" });
    expect(m.subject).toBe("Acme Digital: the quick AI visibility check for Client is ready");
    expect(m.text).toContain("— Acme Digital");
    expect(m.text).not.toMatch(/\$|checkout|WhyThem|money-back|Pro Report/i);
  });
  it("include the action plan for full reports, and the powered-by line only when the agency allows it", () => {
    const m = whiteLabelReadyEmail({ ...base, kind: "snapshot", agencyName: "Acme Digital", poweredBy: true });
    expect(m.text).toContain(base.planUrl);
    expect(m.text).toContain("not affiliated with any AI provider");
  });
  it("fall back to a neutral sender without an agency name", () => {
    const m = whiteLabelReadyEmail({ ...base, kind: "pro" });
    expect(m.subject).toBe("The AI visibility report for Client is ready");
    expect(m.text).toContain("— Your agency");
  });
});
