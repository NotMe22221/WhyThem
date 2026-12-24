import { describe, expect, it } from "vitest";
import { checkDraft, leaderboardDraft, UNSUBSCRIBE_LINE, type Sender } from "@/lib/outreach-drafts";

const sender: Sender = { name: "Sam", postalAddress: "WhyThem, PO Box 123, Austin TX 78701, USA", site: "https://www.whythem.dev" };
const m = {
  site: { brandName: "Acme" },
  overall: { answersTotal: 10, mentionRate: 0.3, promptsTotal: 5 },
  brands: [
    { name: "Globex", mentionRate: 0.9, isTarget: false },
    { name: "Acme", mentionRate: 0.3, isTarget: true },
  ],
  prompts: [{ text: "best crm for startups", winner: "globex", winnerIsTarget: false }],
} as unknown as Parameters<typeof checkDraft>[2];
const r = { id: "t1", accessToken: "tok" };
const lb = { leaderboard: "crm", category: "CRM software", rank: 3, of: 12, share: 0.31, leader: "Globex", leaderShare: 0.72 };

const all = () => [
  checkDraft({ contactName: "Jo Doe", domain: "acme.com", segment: "saas" }, r, m, sender)!,
  checkDraft({ contactName: null, domain: "acme.com", segment: "agency" }, r, m, sender)!,
  checkDraft({ contactName: null, domain: "acme.com" }, r, { ...m, brands: [m.brands[1]] }, sender)!,
  leaderboardDraft({ contactName: "Jo", companyName: "Acme", domain: "acme.com" }, lb, sender)!,
];

describe("outreach drafts", () => {
  it("every draft ends with the sender, postal address and unsubscribe line", () => {
    for (const d of all()) {
      expect(d.body).toContain(sender.postalAddress!);
      expect(d.body.trimEnd().endsWith(UNSUBSCRIBE_LINE)).toBe(true);
      expect(d.body).toContain("Sam, WhyThem · https://www.whythem.dev");
    }
  });
  it("refuses to draft anything without a postal address", () => {
    const none = { ...sender, postalAddress: null };
    expect(checkDraft({ contactName: null, domain: "acme.com" }, r, m, none)).toBeNull();
    expect(checkDraft({ contactName: null, domain: "acme.com", segment: "agencies" }, r, m, none)).toBeNull();
    expect(leaderboardDraft({ contactName: null, companyName: null, domain: "acme.com" }, lb, none)).toBeNull();
  });
  it("leaderboard subjects lead with the share of answers, never a #rank", () => {
    const d = all()[3];
    expect(d.subject).toBe("Acme came up in 31% of AI answers about CRM software");
    expect(d.subject).not.toMatch(/#\d/);
  });
  it("agency first touch: one link, one ask, no prices, the real 10-answer result", () => {
    const d = all()[1];
    expect(d.body).not.toMatch(/\$\d/);
    expect(d.body.match(/https?:\/\//g)).toHaveLength(2); // the /agencies link + the site in the footer
    expect(d.body).toContain("https://www.whythem.dev/agencies");
    expect(d.body).toContain("came up in 3 of 10 answers; Globex came up in 9");
    expect(d.body.split(/\n\n/)[0]).toBe("Hi,");
  });
  it("subjects don't claim ChatGPT alone for a ChatGPT + Perplexity result", () => {
    for (const d of all()) expect(d.subject).not.toMatch(/in ChatGPT$/);
  });
});
