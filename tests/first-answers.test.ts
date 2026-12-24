import { describe, expect, it } from "vitest";
import { answerSnippet, domainNames, namesBrand, pickFirstAnswers, SNIPPET_MAX } from "@/lib/teaser";
import { PH_WINDOW, phHeadScript, phLive, phUrl } from "@/lib/site";
import { appChrome } from "@/components/ui/app-chrome";

describe("first answers: snippet cleaning", () => {
  it("strips markdown, links (keeping their text), URLs and citation markers", () => {
    const raw =
      "## Top picks\n\n1. **Acme** — [Acme](https://acme.com/pricing) has a free tier [1][2].\n- *Globex* is popular 【3†source】 (https://globex.io).\n> Initech[^4] is solid.";
    expect(answerSnippet(raw)).toBe("Top picks Acme — Acme has a free tier. Globex is popular. Initech is solid.");
  });

  it("drops images, tables and code, and collapses whitespace", () => {
    const raw = "![logo](https://x.test/a.png)\n| Tool | Price |\n|---|---|\n| Acme | $9 |\n\n```js\nconsole.log(1)\n```\nDone.";
    expect(answerSnippet(raw)).toBe("Tool Price Acme $9 Done.");
  });

  it("keeps the first 200 characters, cut on a word, with an ellipsis", () => {
    const raw = `${"word ".repeat(80)}end`;
    const s = answerSnippet(raw);
    expect(s.length).toBeLessThanOrEqual(SNIPPET_MAX);
    expect(s.endsWith("word…")).toBe(true);
    expect(answerSnippet("Short answer.")).toBe("Short answer.");
  });

  it("doesn't leave punctuation before the ellipsis", () => {
    const raw = `${"a".repeat(150)} sentence ends here. ${"b".repeat(100)}`;
    expect(answerSnippet(raw)).toMatch(/here…$/);
  });
});

describe("first answers: does it name you", () => {
  it("matches the brand name case-insensitively, as a whole word", () => {
    expect(namesBrand("Try ACME for small teams.", "Acme", "acme.com")).toBe(true);
    expect(namesBrand("Acmetech is great.", "Acme", "acme-hq.com")).toBe(false);
    expect(namesBrand("We like Cal.com and Calendly.", "Cal.com", "cal.com")).toBe(true);
  });

  it("matches the domain and its label", () => {
    expect(namesBrand("See linear.app for details.", "Linear Orbit", "linear.app")).toBe(true);
    expect(namesBrand("Linear is the default for startups.", null, "linear.app")).toBe(true);
    expect(namesBrand("Northwind and Globex lead.", "Linear", "linear.app")).toBe(false);
  });

  it("skips domain labels too short to match safely", () => {
    expect(domainNames("www.ab.io")).toEqual(["ab.io", "ab"]);
    expect(namesBrand("ab testing tools", null, "ab.io")).toBe(false);
  });

  it("finds the label under second-level suffixes", () => {
    expect(domainNames("shop.get-acme.co.uk")).toEqual(["shop.get-acme.co.uk", "get-acme"]);
    expect(namesBrand("get-acme ships fast", null, "shop.get-acme.co.uk")).toBe(true);
  });

  it("matches on the cleaned text, so a bare URL to the site alone isn't a mention", () => {
    const a = pickFirstAnswers([{ engine: "chatgpt_app", question: "q", answerText: "Options: Globex. Source: https://acme.com/blog" }], {
      brand: "Acme",
      domain: "acme.com",
      engineName: (e) => e,
    });
    expect(a[0].namesYou).toBe(false);
  });
});

describe("first answers: picking cards", () => {
  const rows = [
    { engine: "chatgpt_app", question: "Best CRM?", answerText: "Acme and Globex." },
    { engine: "chatgpt_app", question: "Best CRM?", answerText: "Globex again." }, // same question and engine: skipped
    { engine: "perplexity_api", question: "Best CRM?", answerText: "" }, // no text: skipped
    { engine: "perplexity_api", question: "Cheapest CRM?", answerText: "Initech." },
    { engine: "gemini_app", question: "CRM for startups?", answerText: "**Acme** is good." },
    { engine: "claude_api", question: "Another?", answerText: "Hooli." },
  ];
  it("returns up to 3, newest first, one per question and engine", () => {
    const a = pickFirstAnswers(rows, { brand: "Acme", domain: "acme.com", engineName: (e) => e.toUpperCase() });
    expect(a.map((x) => [x.engine, x.question, x.namesYou])).toEqual([
      ["chatgpt_app", "Best CRM?", true],
      ["perplexity_api", "Cheapest CRM?", false],
      ["gemini_app", "CRM for startups?", true],
    ]);
    expect(a[2]).toMatchObject({ engineName: "GEMINI_APP", snippet: "Acme is good." });
  });
  it("shows different engines before a second answer from the same one", () => {
    const same = [
      { engine: "claude_api", question: "A?", answerText: "a" },
      { engine: "claude_api", question: "B?", answerText: "b" },
      { engine: "claude_api", question: "C?", answerText: "c" },
      { engine: "chatgpt_app", question: "A?", answerText: "d" },
    ];
    const a = pickFirstAnswers(same, { domain: "acme.com", engineName: (e) => e });
    expect(a.map((x) => `${x.engine}:${x.question}`)).toEqual(["claude_api:A?", "claude_api:B?", "chatgpt_app:A?"]);
  });
  it("returns nothing when there are no answers yet", () => {
    expect(pickFirstAnswers([], { domain: "acme.com", engineName: (e) => e })).toEqual([]);
  });
});

describe("Product Hunt launch bar", () => {
  it("only accepts a Product Hunt https address", () => {
    expect(phUrl("")).toBeNull();
    expect(phUrl(undefined)).toBeNull();
    expect(phUrl("https://www.producthunt.com/posts/whythem")).toBe("https://www.producthunt.com/posts/whythem");
    expect(phUrl("http://www.producthunt.com/posts/whythem")).toBeNull();
    expect(phUrl("https://producthunt.com.evil.test/x")).toBeNull();
  });

  it("is live from Dec 29 08:00 UTC until Jan 2 08:00 UTC", () => {
    expect(phLive(Date.parse("2026-12-29T07:59:59Z"))).toBe(false);
    expect(phLive(Date.parse("2026-12-29T08:00:00Z"))).toBe(true);
    expect(phLive(Date.parse("2027-01-01T23:00:00Z"))).toBe(true);
    expect(phLive(Date.parse("2027-01-02T08:00:00Z"))).toBe(false);
    expect(PH_WINDOW).toEqual({ start: "2026-12-29T08:00:00Z", end: "2027-01-02T08:00:00Z" });
  });

  it("head script marks <html> only inside the window and when not dismissed", () => {
    const run = (now: string, dismissed: boolean) => {
      const attrs: Record<string, string> = {};
      const Date_ = { now: () => Date.parse(now) };
      const localStorage = { getItem: (k: string) => (dismissed && k === "wt_ph_dismissed" ? "1" : null) };
      const document = { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } };
      new Function("Date", "localStorage", "document", phHeadScript())(Date_, localStorage, document);
      return "data-ph" in attrs;
    };
    expect(run("2026-12-29T12:00:00Z", false)).toBe(true);
    expect(run("2026-12-29T12:00:00Z", true)).toBe(false);
    expect(run("2026-12-28T12:00:00Z", false)).toBe(false);
    expect(run("2027-01-03T12:00:00Z", false)).toBe(false);
  });
});

describe("compact app chrome", () => {
  it("the head script in app/layout.tsx applies the same rule as appChrome()", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
    const m = src.match(/const APP_CHROME_SCRIPT = (`[^`]*`);/);
    expect(m).toBeTruthy();
    const script = new Function(`return ${m![1]}`)() as string;
    const cases: [string, string, string | null][] = [
      ["/r/abc", "?t=x", "owner"],
      ["/r/abc/answers", "?s=x", "guest"],
      ["/p/abc", "?t=x", "owner"],
      ["/p/abc", "?s=x", "guest"],
      ["/checkout", "?tier=pro", "checkout"],
      ["/refer", "?r=1&t=2", "owner"],
      ["/reports", "", "guest"],
      ["/t/abc", "?t=x", null],
      ["/", "", null],
      ["/report", "", null],
      ["/pricing", "", null],
    ];
    for (const [pathname, search, want] of cases) {
      const attrs: Record<string, string> = {};
      new Function("location", "document", script)({ pathname, search }, { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } });
      expect(attrs["data-app"] ?? null, pathname + search).toBe(want);
      expect(appChrome(pathname, search), pathname + search).toBe(want);
    }
  });
});
