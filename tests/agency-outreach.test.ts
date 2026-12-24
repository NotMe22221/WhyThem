import { describe, expect, it } from "vitest";
import { checkFacts, findingLine, joinList, linkedInDm, mailtoHref, outreachEmail } from "@/app/agency/outreach";

// Shaped like a stored quick check: 5 questions on 2 engines = 10 answers.
const metrics = {
  site: { brandName: "Northwind Dental" },
  overall: { mentionRate: 0.3, answersTotal: 10, promptsTotal: 5 },
  brands: [
    { name: "Bright Smiles", mentionRate: 0.9 },
    { name: "Northwind Dental", isTarget: true, mentionRate: 0.3 },
    { name: "Globex Dental", mentionRate: 0.5 },
  ],
  engines: { chatgpt_app: {}, perplexity_api: {} },
};
const sender = { agencyName: "Brightpixel SEO", bookingUrl: "https://cal.com/bp", contactEmail: "hi@brightpixelseo.com" };
const link = "https://www.whythem.dev/t/abc?s=xyz";

describe("checkFacts", () => {
  it("uses the same numbers as the quick-check page (mention rate × answers, first rival)", () => {
    expect(checkFacts(metrics, "northwind.com")).toEqual({
      brand: "Northwind Dental",
      questions: 5,
      answers: 10,
      mentioned: 3,
      rival: { name: "Bright Smiles", mentioned: 9 },
      engines: ["ChatGPT", "Perplexity"],
    });
  });
  it("is null for a check with no answers", () => {
    expect(checkFacts({ overall: { answersTotal: 0 } }, "x.com")).toBeNull();
    expect(checkFacts(null, "x.com")).toBeNull();
  });
  it("names each engine once in plain text", () => {
    expect(checkFacts({ ...metrics, engines: { chatgpt_app: {}, chatgpt_api: {}, google_aio: {} } }, "x")!.engines).toEqual(["ChatGPT", "Google AI Overviews"]);
  });
});

describe("outreach messages", () => {
  const f = checkFacts(metrics, "northwind.com")!;
  it("states only measured facts", () => {
    expect(findingLine(f)).toBe("I asked ChatGPT and Perplexity 5 questions your buyers ask. Northwind Dental came up in 3 of 10 answers; Bright Smiles in 9.");
    expect(findingLine({ ...f, mentioned: 0, rival: null })).toBe("I asked ChatGPT and Perplexity 5 questions your buyers ask. Northwind Dental didn't come up in any of the 10 answers.");
  });
  it("email carries the share link, the agency signature and booking link", () => {
    const e = outreachEmail(f, link, sender);
    expect(e.subject).toBe("AI recommends Bright Smiles over Northwind Dental");
    expect(e.body).toContain(findingLine(f));
    expect(e.body).toContain(link);
    expect(e.body).toContain("Brightpixel SEO\nhi@brightpixelseo.com\nBook a call: https://cal.com/bp");
    expect(e.body.toLowerCase()).not.toContain("whythem.dev/?");
  });
  it("subject doesn't claim a rival leads when it doesn't", () => {
    expect(outreachEmail({ ...f, mentioned: 9, rival: { name: "B", mentioned: 3 } }, link, sender).subject).toBe("What AI says when buyers ask about Northwind Dental");
  });
  it("LinkedIn DM is short and has the link", () => {
    const dm = linkedInDm(f, link, { agencyName: "Brightpixel SEO" });
    expect(dm).toContain(link);
    expect(dm).not.toContain("Book a call");
    expect(dm.length).toBeLessThan(400);
  });
  it("joins lists and builds mailto links", () => {
    expect(joinList(["A", "B", "C"])).toBe("A, B and C");
    expect(mailtoHref("", "Hi there", "a&b\nc")).toBe("mailto:?subject=Hi%20there&body=a%26b%0Ac");
  });
});
