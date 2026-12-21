import { describe, expect, it } from "vitest";
import { cleanAnswer, heuristicExtraction, sentenceAt } from "@/lib/pipeline/extract";

const brands = [
  { key: "target", name: "Cal.com", domain: "cal.com", isTarget: true },
  { key: "calendly", name: "Calendly", domain: "calendly.com" },
];

const chatgpt = `Here are strong options for sales teams:

![Cal.com | Share your availability](https://images.openai.com/static-rsc-4/abc)

### Cal.com
Open-source scheduling with routing forms and round-robin for sales teams. [cal.com](https://cal.com/?utm_source=chatgpt.com) 【3†source】

**Calendly**: The most widely used option, with deep CRM integrations.`;

describe("cleanAnswer", () => {
  it("removes images, URLs and citation markers but keeps link text", () => {
    const c = cleanAnswer(chatgpt);
    expect(c).not.toMatch(/images\.openai|https?:|【/);
    expect(c).toContain("Open-source scheduling");
    expect(c).toContain("cal.com");
  });
});

describe("quotes", () => {
  it("joins a bare heading with its description", () => {
    const ex = heuristicExtraction(chatgpt, brands);
    expect(ex.brandsInOrder[0]).toBe("target");
    expect(ex.quotes.target).toMatch(/^Cal\.com — Open-source scheduling/);
    expect(ex.quotes.calendly).toMatch(/Calendly.*CRM integrations/);
  });
  it("keeps normal sentences as-is", () => {
    const t = "Many teams pick Calendly. It is easy to set up.";
    expect(sentenceAt(t, t.indexOf("Calendly"))).toBe("Many teams pick Calendly.");
  });
});
