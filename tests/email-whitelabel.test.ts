import { describe, expect, it } from "vitest";
import { whiteLabelReadyEmail } from "@/lib/email";

const base = {
  domain: "client.com",
  name: "Client",
  clientUrl: "https://x/r/1?s=share",
  teamPlanUrl: "https://x/p/1?s=share",
  ownerUrl: "https://x/r/1?t=owner",
  headline: "AI picks Rival",
  dashboard: true,
};

describe("white-label report ready email (the agency is the reader)", () => {
  it("says which link goes to the client, which to their team and which the agency keeps", () => {
    const m = whiteLabelReadyEmail({ ...base, kind: "snapshot" });
    expect(m.subject).toBe("The Snapshot for client.com is ready");
    expect(m.text).toContain("The Snapshot for Client (client.com) is ready.");
    expect(m.text).toContain("Send your client this read-only link (your branding, no WhyThem):\nhttps://x/r/1?s=share");
    expect(m.text).toContain("Plan link for their team (they can tick tasks off; progress is shared):\nhttps://x/p/1?s=share");
    expect(m.text).toContain("Your owner link (keep this one for yourself):\nhttps://x/r/1?t=owner");
    expect(m.text).toContain("Headline: AI picks Rival");
    expect(m.text).toContain("/agency");
  });
  it("only promises 'no WhyThem' when the agency hasn't turned on the Powered by WhyThem line", () => {
    const off = whiteLabelReadyEmail({ ...base, kind: "pro", poweredBy: false });
    expect(off.text).toContain("(your branding, no WhyThem)");
    const on = whiteLabelReadyEmail({ ...base, kind: "pro", poweredBy: true });
    expect(on.text).toContain('Send your client this read-only link (your branding, with the small "Powered by WhyThem" line you turned on):\nhttps://x/r/1?s=share');
    expect(on.text).not.toContain("no WhyThem");
  });
  it("puts the read-only link first, so the owner link isn't the one forwarded by mistake", () => {
    const m = whiteLabelReadyEmail({ ...base, kind: "pro" });
    expect(m.text.indexOf("?s=share")).toBeLessThan(m.text.indexOf("?t=owner"));
    expect(m.subject).toBe("The Pro Report for client.com is ready");
  });
  it("carries no pricing, checkout or upsell", () => {
    for (const kind of ["teaser", "snapshot", "pro"]) {
      const m = whiteLabelReadyEmail({ ...base, kind });
      expect(m.subject + m.text).not.toMatch(/\$|checkout|upgrade|money-back|refer/i);
    }
  });
  it("quick checks have no team plan link; a report without an agency account has no dashboard line", () => {
    const m = whiteLabelReadyEmail({ ...base, kind: "teaser", clientUrl: "https://x/t/1?s=share", dashboard: false });
    expect(m.subject).toBe("The quick check for client.com is ready");
    expect(m.text).toContain("https://x/t/1?s=share");
    expect(m.text).not.toContain("/p/1");
    expect(m.text).not.toContain("/agency");
  });
  it("doesn't repeat the domain when the brand name is the domain", () => {
    const m = whiteLabelReadyEmail({ ...base, kind: "snapshot", name: "client.com" });
    expect(m.text).toContain("The Snapshot for client.com is ready.");
  });
});
