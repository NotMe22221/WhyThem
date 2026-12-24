import { describe, expect, it } from "vitest";
import { checkFacts, clientEmail, findingLine, joinList, linkedInDm, mailtoHref, outreachEmail } from "@/app/agency/outreach";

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

describe("clientEmail", () => {
  it("sends only read-only links, with the plan link when there is one", async () => {
    const { clientEmail } = await import("@/app/agency/outreach");
    const e = clientEmail({ brand: "Acme", kind: "snapshot", clientLink: "https://x/r/1?s=abc", planLink: "https://x/p/1?s=abc", sender });
    expect(e.subject).toBe("Acme: your AI visibility report");
    expect(e.body).toContain("Report: https://x/r/1?s=abc\nAction plan: https://x/p/1?s=abc");
    expect(e.body).toContain("Happy to walk you through it: https://cal.com/bp");
    expect(e.body).not.toContain("?t=");
    expect(e.body.endsWith("Brightpixel SEO\nhi@brightpixelseo.com")).toBe(true);
  });
});

describe("dashboard labels", async () => {
  const { brandReady, kindLabel, parseDomains, shortDate, statusLabel } = await import("@/app/agency/labels");
  it("uses human labels and short dates", () => {
    expect([kindLabel("teaser"), kindLabel("snapshot"), kindLabel("pro")]).toEqual(["Quick check", "Snapshot", "Pro"]);
    expect([statusLabel("queued"), statusLabel("running"), statusLabel("complete"), statusLabel("failed")]).toEqual(["Building…", "Building…", "Ready", "Failed"]);
    expect(shortDate(new Date("2026-12-24T23:30:00Z"), new Date("2026-12-25T01:00:00Z"))).toBe("Dec 24");
    expect(shortDate(new Date("2025-03-02T12:00:00Z"), new Date("2026-12-25T01:00:00Z"))).toBe("Mar 2, 2025");
  });
  it("needs a name plus a logo or booking link before the first report", () => {
    expect(brandReady({ agencyName: "Bright", logoUrl: "", bookingUrl: "" })).toBe(false);
    expect(brandReady({ agencyName: " ", logoUrl: "https://b.co/l.png" })).toBe(false);
    expect(brandReady({ agencyName: "Bright", logoUrl: "https://b.co/l.png" })).toBe(true);
    expect(brandReady({ agencyName: "Bright", bookingUrl: "https://cal.com/b" })).toBe(true);
    expect(brandReady({ agencyName: "Bright", logoUrl: "javascript:alert(1)" })).toBe(false);
  });
  it("parses up to N prospect domains, de-duplicated", () => {
    const r = parseDomains("https://www.acme.com/about\nacme.com, globex.com\n\nnot a domain\ninitech.io hooli.com", 2);
    expect(r.domains).toEqual(["acme.com", "globex.com"]);
    expect(r.over).toBe(2);
    expect(r.invalid).toEqual(["not a domain"]);
  });
});

describe("plan links in client deliveries", async () => {
  const { readFileSync } = await import("node:fs");
  const { PLAN_VIEWER_LINKS } = await import("@/app/agency/labels");
  it("are only offered once the /p page accepts the read-only share token (?s=)", () => {
    // The dashboard puts /p/<id>?s=… in "Copy plan link" and the client email. If /p only accepts ?t=, that link 404s.
    const plan = readFileSync(new URL("../app/p/[id]/page.tsx", import.meta.url), "utf8");
    const acceptsShare = /\bsp\.s\b|searchParams\)?\.s\b|reportAccess\([^)]*,\s*s\b/.test(plan);
    expect(
      PLAN_VIEWER_LINKS,
      acceptsShare
        ? "app/p/[id]/page.tsx now reads ?s=: set PLAN_VIEWER_LINKS = true in app/agency/labels.ts, then curl /p/<id>?s=<shareToken> for a 200"
        : "PLAN_VIEWER_LINKS is on but app/p/[id]/page.tsx does not read ?s=: agencies would send clients a plan link that 404s",
    ).toBe(acceptsShare);
  });
  it("leave the plan line out of the client email when there is no plan link", () => {
    const e = clientEmail({ brand: "Acme", kind: "snapshot", clientLink: "https://x/r/1?s=abc", planLink: undefined, sender });
    expect(e.body).toContain("Report: https://x/r/1?s=abc");
    expect(e.body).not.toContain("Action plan");
    expect(e.body).not.toContain("/p/");
  });
});

describe("client list", async () => {
  const { groupClients, clientCsvRow, searchText, CLIENT_CSV_HEAD } = await import("@/app/agency/clients");
  const d = (s: string) => new Date(`2026-12-${s}T10:00:00Z`);
  const row = (id: string, o: Partial<Parameters<typeof groupClients>[0][number]> = {}) => ({
    id,
    domain: "acme.com",
    kind: "pro",
    status: "complete",
    score: 40,
    token: "t",
    shareToken: "s",
    createdAt: d("01"),
    completedAt: d("01"),
    parentReportId: null,
    source: "agency",
    ...o,
  });
  const rows = [
    row("p1", { score: 41, createdAt: d("01") }),
    row("c1", { score: 48, createdAt: d("09"), parentReportId: "p1", source: "rerun" }),
    row("c2", { status: "running", score: null, createdAt: d("20"), completedAt: null, parentReportId: "c1", source: "rerun" }),
    row("snap", { kind: "snapshot", score: 30, createdAt: d("02") }), // a separate chain: never in the score history
    row("q", { domain: "prospect.io", kind: "teaser", score: 12, createdAt: d("15") }),
  ];
  const views = new Map([
    ["c1", { n: 2, last: d("12") }],
    ["p1", { n: 1, last: d("03") }],
  ]);
  const trend = new Map([["c1", { line: "Mentioned 12% → 19% · clear gain", clear: true, points: 7 }]]);
  const clients = groupClients(rows, { brand: (id) => (id === "c1" ? "Acme" : null), views, trend });

  it("groups one row per client, newest client first, latest report on top", () => {
    expect(clients.map((c) => c.domain)).toEqual(["acme.com", "prospect.io"]);
    const acme = clients[0];
    expect(acme.latest.id).toBe("c2");
    expect(acme.latestDone?.id).toBe("c1");
    expect(acme.reports.map((r) => r.id)).toEqual(["c2", "c1", "snap", "p1"]);
    expect(acme.brand).toBe("Acme");
    expect(clients[1].brand).toBe("prospect.io");
  });
  it("shows the chain's trend and score history, and sums views", () => {
    const acme = clients[0];
    expect(acme.trend?.line).toBe("Mentioned 12% → 19% · clear gain");
    expect(acme.history).toEqual([41, 48]);
    expect(acme.views).toEqual({ n: 3, last: d("12") });
    expect(clients[1].history).toEqual([]);
    expect(clients[1].views.n).toBe(0);
  });
  it("search text and CSV row", () => {
    expect(searchText(clients[0])).toBe("acme.com acme");
    expect(CLIENT_CSV_HEAD).toEqual(["domain", "brand", "latest kind", "latest date", "score", "trend", "views", "client link"]);
    expect(clientCsvRow(clients[0], "https://x/v/c1?s=s")).toEqual(["acme.com", "Acme", "Pro", "2026-12-01", 48, "Mentioned 12% → 19% · clear gain", 3, "https://x/v/c1?s=s"]);
    expect(clientCsvRow(clients[1], null)).toEqual(["prospect.io", "prospect.io", "Quick check", "2026-12-01", 12, "", 0, ""]);
  });
});

describe("client list: trend stays within one chain", async () => {
  const { groupClients } = await import("@/app/agency/clients");
  it("a newer separate report hides an older chain's trend", () => {
    const base = { domain: "a.com", kind: "pro", status: "complete", token: "t", shareToken: "s", completedAt: null };
    const rows = [
      { ...base, id: "p", score: 40, createdAt: new Date("2026-12-01"), parentReportId: null, source: "agency" },
      { ...base, id: "c", score: 45, createdAt: new Date("2026-12-10"), parentReportId: "p", source: "rerun" },
      { ...base, id: "n", kind: "snapshot", score: 30, createdAt: new Date("2026-12-20"), parentReportId: null, source: "agency" },
    ];
    const [c] = groupClients(rows, { trend: new Map([["c", { line: "x", clear: false, points: 1 }]]) });
    expect(c.latestDone?.id).toBe("n");
    expect(c.trend).toBeNull();
    expect(c.history).toEqual([]);
  });
});
