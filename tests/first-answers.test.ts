import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { answerSnippet, brandHit, cleanAnswer, domainNames, firstAnswers, namesBrand, pickFirstAnswers, snippetAround, SNIPPET_MAX } from "@/lib/teaser";
import { PH_WINDOW, phHeadScript, phLive, phPhase, phUrl } from "@/lib/site";
import { HIDE_SITE_CHROME_CSS, HideSiteChrome } from "@/components/ui/HideSiteChrome";
import { PROOF } from "@/lib/offer-copy";
import { answersLink } from "@/lib/report-numbers";

// firstAnswers() reads engine runs from the database: a stub that counts lookups (the pure helpers don't touch it).
const db = vi.hoisted(() => ({ lookups: 0, rows: [] as { engine: string; question: string; answerText: string | null }[] }));
vi.mock("@/lib/db", () => {
  const chain = (result: () => unknown) => {
    const c: Record<string, unknown> = {};
    for (const k of ["from", "innerJoin", "where", "orderBy", "limit"]) c[k] = () => c;
    c.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result()).then(res, rej);
    return c;
  };
  return {
    getDb: async () => ({
      select: (cols: Record<string, unknown>) =>
        "answerText" in cols
          ? chain(() => {
              db.lookups++;
              return db.rows;
            })
          : chain(() => [{ name: "Linear" }]),
    }),
    schema: new Proxy({}, { get: () => new Proxy({}, { get: (_, k) => String(k) }) }),
  };
});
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

  it("doesn't count an everyday word: a one-word name must be written with a capital", () => {
    expect(namesBrand("Plan a linear roadmap with Jira.", "Linear", "linear.app")).toBe(false);
    expect(namesBrand("Plan a linear roadmap with Jira.", null, "linear.app")).toBe(false);
    expect(namesBrand("Build on the notion of a wiki.", "Notion", "notion.so")).toBe(false);
    expect(namesBrand("Start on monday with Asana.", null, "monday.com")).toBe(false);
    expect(namesBrand("Teams pick Notion or Coda.", "Notion", "notion.so")).toBe(true);
    expect(namesBrand("LINEAR and Jira both work.", "Linear", "linear.app")).toBe(true);
    expect(namesBrand("Try monday.com for boards.", "monday.com", "monday.com")).toBe(true);
    // Not a plain word (dots, digits, inner capitals, hyphens): any case counts.
    expect(namesBrand("we use hubspot daily", "HubSpot", "hubspot.com")).toBe(true);
    expect(namesBrand("1password is popular", "1Password", "1password.com")).toBe(true);
  });

  it("finds the first hit across names", () => {
    expect(brandHit("Try linear.app or Linear.", "Linear", "linear.app")).toEqual({ index: 4, length: 10 });
    expect(brandHit("a linear plan, then Linear.", "Linear", "linear.app")).toEqual({ index: 20, length: 6 });
  });

  it("skips domain labels too short to match safely", () => {
    expect(domainNames("www.ab.io")).toEqual(["ab.io", "ab"]);
    expect(namesBrand("ab testing tools", null, "ab.io")).toBe(false);
  });

  it("finds the label under second-level suffixes", () => {
    expect(domainNames("shop.get-acme.co.uk")).toEqual(["shop.get-acme.co.uk", "get-acme"]);
    expect(namesBrand("get-acme ships fast", null, "shop.get-acme.co.uk")).toBe(true);
  });

  it("shows the part of the answer that names you, when it's past the first 200 characters", () => {
    const long = `${"Other tools lead here. ".repeat(12)}For small teams, Acme is the pick. ${"More text follows. ".repeat(10)}`;
    const [a] = pickFirstAnswers([{ engine: "claude_api", question: "q", answerText: long }], { brand: "Acme", domain: "acme.com", engineName: (e) => e });
    expect(a.namesYou).toBe(true);
    expect(a.snippet.startsWith("…For small teams, Acme is the pick.")).toBe(true);
    expect(a.snippet.length).toBeLessThanOrEqual(SNIPPET_MAX);
    // Early hit or no hit: the start of the answer, as before.
    expect(snippetAround(cleanAnswer("Acme leads. Then more."), { index: 0, length: 4 })).toBe("Acme leads. Then more.");
    expect(snippetAround(cleanAnswer(long), null)).toBe(answerSnippet(long));
  });

  it("starts a few words before the hit in a long sentence", () => {
    const plain = `${"word ".repeat(80)}Acme ${"tail ".repeat(40)}`.trim();
    const s = snippetAround(plain, brandHit(plain, "Acme", "acme.com"));
    expect(s.startsWith("…word")).toBe(true);
    expect(s).toContain("Acme");
    expect(s.length).toBeLessThanOrEqual(SNIPPET_MAX);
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
    expect(PH_WINDOW).toEqual({ start: "2026-12-29T08:00:00Z", dayEnd: "2026-12-30T08:00:00Z", end: "2027-01-02T08:00:00Z" });
  });

  it("says 'live today' only on launch day (one Pacific day), then the dated line", () => {
    expect(phPhase(Date.parse("2026-12-29T07:59:59Z"))).toBeNull();
    expect(phPhase(Date.parse("2026-12-29T08:00:00Z"))).toBe("today");
    expect(phPhase(Date.parse("2026-12-30T07:59:59Z"))).toBe("today");
    expect(phPhase(Date.parse("2026-12-30T08:00:00Z"))).toBe("after");
    expect(phPhase(Date.parse("2027-01-02T07:59:59Z"))).toBe("after");
    expect(phPhase(Date.parse("2027-01-02T08:00:00Z"))).toBeNull();
    // The bar's two lines, switched by html[data-ph]; "today" never shows after the launch day.
    const bar = readFileSync(new URL("../components/marketing/LaunchBar.tsx", import.meta.url), "utf8");
    expect(bar).toMatch(/className="ph-today">We&apos;re live on Product Hunt today\.</);
    expect(bar).toMatch(/className="ph-after">We launched on Product Hunt on December 29\.</);
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
    expect(css).toContain(`html:not([data-ph="today"]) .ph-today`);
    expect(css).toContain(`html:not([data-ph="after"]) .ph-after`);
  });

  it("head script marks <html> only inside the window and when not dismissed", () => {
    const run = (now: string, dismissed: boolean) => {
      const attrs: Record<string, string> = {};
      const Date_ = { now: () => Date.parse(now) };
      const localStorage = { getItem: (k: string) => (dismissed && k === "wt_ph_dismissed" ? "1" : null) };
      const document = { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } };
      new Function("Date", "localStorage", "document", phHeadScript())(Date_, localStorage, document);
      return attrs["data-ph"] ?? null;
    };
    expect(run("2026-12-29T12:00:00Z", false)).toBe("today");
    expect(run("2026-12-29T12:00:00Z", true)).toBeNull();
    expect(run("2026-12-28T12:00:00Z", false)).toBeNull();
    expect(run("2026-12-30T07:59:59Z", false)).toBe("today");
    expect(run("2026-12-30T08:00:00Z", false)).toBe("after");
    expect(run("2026-12-31T12:00:00Z", false)).toBe("after");
    expect(run("2026-12-31T12:00:00Z", true)).toBeNull();
    expect(run("2027-01-03T12:00:00Z", false)).toBeNull();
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

describe("first answers: lookups while polling", () => {
  it("serves repeated polls from one lookup for a few seconds, longer once the engines are done", async () => {
    db.rows = [{ engine: "claude_api", question: "Best tool?", answerText: "Linear leads." }];
    db.lookups = 0;
    const r = { id: "cache-test", status: "running_engines", domain: "linear.app", brandId: "b1" };
    const t = 1_000_000;
    const a = await firstAnswers(r, t);
    expect(a).toMatchObject([{ engine: "claude_api", namesYou: true, snippet: "Linear leads." }]);
    await firstAnswers(r, t + 2_500);
    await firstAnswers(r, t + 5_000);
    expect(db.lookups).toBe(1);
    await firstAnswers(r, t + 8_000);
    expect(db.lookups).toBe(2);
    // A new status looks up again, then holds for a minute.
    await firstAnswers({ ...r, status: "extracting" }, t + 9_000);
    await firstAnswers({ ...r, status: "extracting" }, t + 60_000);
    expect(db.lookups).toBe(3);
    // Not building: nothing, and no lookup.
    expect(await firstAnswers({ ...r, status: "complete" }, t + 61_000)).toEqual([]);
    expect(db.lookups).toBe(3);
  });
});

describe("white-label pages hide our chrome while building too", () => {
  it("renders the hoisted hide style", () => {
    expect(HIDE_SITE_CHROME_CSS).toBe(".site-chrome{display:none}");
    expect(renderToStaticMarkup(createElement(HideSiteChrome))).toContain(HIDE_SITE_CHROME_CSS);
  });
  it("ProgressView and the /t building branch use it for white-label reports", () => {
    const pv = readFileSync(new URL("../components/ProgressView.tsx", import.meta.url), "utf8");
    expect(pv).toMatch(/const hideChrome = whiteLabel \|\| wlFromPoll \? <HideSiteChrome \/> : null;/);
    expect(pv.match(/\{hideChrome\}/g)?.length).toBe(2); // building and failed views
    const t = readFileSync(new URL("../app/t/[id]/page.tsx", import.meta.url), "utf8");
    expect(t).toMatch(/<ProgressView[\s\S]*?whiteLabel=\{!!r\.whiteLabel\}[\s\S]*?\/>/);
  });
});

describe("restored claim: every number links to the raw answers", () => {
  it("is only made while the report links its numbers to filtered answers", () => {
    expect(PROOF.short).toMatch(/every number links to the raw AI answers/i);
    // The filtered link keeps the viewer's token and adds the filter.
    expect(answersLink("/r/x/answers?s=tok", { brand: "target" })).toBe("/r/x/answers?s=tok&brand=target");
    expect(answersLink("/r/x/answers?t=tok", { q: "p1", engine: "claude_api" })).toBe("/r/x/answers?t=tok&q=p1&engine=claude_api#q-p1");
    // FullReport links the headline rate, each engine rate, each brand and each question. If these go, PROOF must go too.
    const src = readFileSync(new URL("../components/report/FullReport.tsx", import.meta.url), "utf8");
    expect(src).toContain("const ans = (f: AnswersFilter = {}) => answersLink(answersHref, f);");
    for (const use of ['href={ans({ brand: "target" })}', "ans({ engine: e })", "href={ans({ brand: b.key })}", "href={ans({ q: p.id })}"]) expect(src).toContain(use);
  });
});
