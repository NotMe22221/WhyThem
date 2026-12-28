/**
 * "Start here this week": up to three concrete first actions picked from a report's own numbers. Pure (unit-tested),
 * shared by the web report and the PDF, and always led by plan task #1 so the report, the summary's "Start with:"
 * sentence and the action plan agree on where to start.
 */
import type { Fix } from "@/lib/analysis/recommendations";
import { firstPlanFix } from "@/lib/analysis/summary-template";
import { engineName, pitchFor, sortEngines, engineCountLabel } from "@/lib/report-numbers";
import type { ViewReport } from "@/lib/view";

export { firstPlanFix };

export type StartAction = {
  /** What kind of action this is (stable, for tests and styling). */
  key: "plan" | "pitch" | "fixkit" | "gap" | "blocker" | "review";
  title: string;
  /** One measured fact from this report that makes it worth doing. */
  why: string;
  /** The first step, when there is one worth spelling out (plan task #1: the first sentence of its how-to). */
  how?: string;
  href: string;
  cta: string;
};

export type StartHereInput = Pick<ViewReport, "kind" | "fixes" | "fixkit" | "tech" | "domain"> & {
  metrics: Pick<ViewReport["metrics"], "site" | "outreach" | "brands" | "prompts"> & { sources?: ViewReport["metrics"]["sources"] };
};

/** Plan task anchor (contract 5): `task-<task id with ":" replaced by "-">`, e.g. task-fix-listicle-gap. */
export const planTaskAnchor = (fixId: string) => `task-fix-${fixId}`.replace(/:/g, "-");

const lcFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const pctOf = (x: number) => `${Math.round(x * 100)}%`;
const shorten = (t: string, n = 70) => (t.length > n ? `${t.slice(0, n - 2).trimEnd()}…` : t);
const PITCHABLE = new Set(["listicle", "review", "news", "social", "qa"]);
/** Titles compared loosely ("Answer your buyers' questions" = "answer your buyers’ questions on your site."). */
const sameAdvice = (t: string) => t.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * The first sentence of a how-to, as one readable line: code blocks become inline text ("Add to robots.txt:
 * User-agent: OAI-SearchBot / Allow: /."), backticks go, and a sentence never ends on a dangling colon.
 */
export function firstSentence(text: string): string {
  const flat = text
    // A code block ends the sentence it completes ("Add to robots.txt:" + the lines to add).
    .replace(/```[a-z]*\n?([\s\S]*?)```/g, (_, code: string) => ` ${code.trim().split(/\n+/).join(" / ").replace(/[.!?]?$/, ".")} `)
    .replace(/`/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!flat) return "";
  // A sentence ends at . ! or ? followed by a space and a capital, digit or quote ("Builder.io" and "e.g. x" never split).
  const m = /^(.+?[.!?]["”’)]?)(?=\s+["“A-Z0-9]|$)/.exec(flat);
  const s = (m?.[1] ?? flat).trim();
  return /[.!?]["”’)]?$/.test(s) ? s : `${s.replace(/[:;,]\s*$/, "")}.`;
}

/** Engines that cite a page, in report order: "ChatGPT, Perplexity and Claude", or "5 AI engines" past three. */
function engineList(engines: string[]) {
  const names = [...new Set(sortEngines(engines).map(engineName))];
  if (names.length > 3) return engineCountLabel(engines);
  return names.length <= 1 ? (names[0] ?? "AI") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Which fixes cover the same ground as a later card, so the same advice never appears twice. */
const COVERS: Record<string, StartAction["key"][]> = {
  "comparison-pages": ["gap", "fixkit"],
  "review-sites": ["review"],
  "robots-oai": ["blocker"],
  "robots-pplx": ["blocker"],
  "robots-claude": ["blocker"],
  indexing: ["blocker"],
  "js-render": ["blocker"],
};

/** Technical checks that map to a blocker fix (lib/analysis/recommendations), so the card can use the fix's wording. */
const TECH_FIX: Record<string, string> = { "oai-searchbot": "robots-oai", perplexitybot: "robots-pplx", claudebot: "robots-claude", googlebot: "indexing", snippets: "indexing", js: "js-render" };

export function startHere(v: StartHereInput, opts: { planHref?: string } = {}): StartAction[] {
  const m = v.metrics;
  const brand = m.site.brandName;
  const isPro = v.kind === "pro";
  const rival = m.brands.find((b) => !b.isTarget);
  const me = m.brands.find((b) => b.isTarget);
  const out: StartAction[] = [];
  const said = (title: string) => out.some((o) => sameAdvice(o.title) === sameAdvice(title));
  const blocked = new Set<StartAction["key"]>();

  // 1. Plan task #1 (contract 6), linking to the same task in the action plan (contract 5).
  const first = firstPlanFix(v.fixes) as Fix | undefined;
  if (first) {
    out.push({
      key: "plan",
      title: first.title,
      why: firstSentence(first.why),
      how: firstSentence(first.how) || undefined,
      href: opts.planHref ? `${opts.planHref}#${planTaskAnchor(first.id)}` : "#plan",
      cta: opts.planHref ? "Open in your plan" : "See it in the plan",
    });
    for (const k of COVERS[first.id] ?? []) blocked.add(k);
  }

  // Candidate cards, each built only when this report has the data for it.
  const outreach = [...(m.outreach ?? [])].filter((o) => !o.note && PITCHABLE.has(o.type)).sort((a, b) => b.citations - a.citations);
  const pitch = (): StartAction | null => {
    const top = outreach[0];
    if (!top) return null;
    const pitches = v.fixkit ? pitchFor(isPro ? m.outreach : m.outreach.slice(0, 8), v.fixkit.pitchEmails ?? []) : new Map<string, number>();
    const n = pitches.get(top.url);
    return {
      key: "pitch",
      title: `Pitch “${shorten(top.title || top.domain)}”`,
      why: `${top.domain} · cited ${top.citations}× by ${engineList(top.engines)}`,
      href: n != null ? `#pitch-${n}` : "#sources",
      cta: n != null ? "Copy the pitch" : "See the outreach list",
    };
  };
  const rates = rival && me ? `AI mentions ${rival.name} in ${pctOf(rival.mentionRate)} of answers and ${brand} in ${pctOf(me.mentionRate)}` : null;
  const comparisons = m.prompts.filter((p) => p.intent === "comparison").length;
  const fixkit = (): StartAction | null => {
    if (!v.fixkit?.comparisonPage) return null;
    const asked = comparisons ? `${comparisons} of your ${m.prompts.length} buyer questions compare products` : null;
    const why = [asked, rates].filter(Boolean).join("; ");
    return {
      key: "fixkit",
      title: "Publish the comparison page draft",
      why: why ? `${why.charAt(0).toUpperCase()}${why.slice(1)}.` : `Drafted for ${v.fixkit.comparisonPage.h1}.`,
      href: "#fixkit-comparison",
      cta: "Copy the draft",
    };
  };
  const inv = m.site.urlInventory ?? {};
  const siteRead = m.site.usedContextDev || m.site.pages.length > 0 || Number(inv.total ?? 0) > 0;
  const found = Number(inv.total ?? 0);
  const checked = found > 0 ? `among the ${found} pages we found on ${v.domain}` : `on ${v.domain}`;
  const gap = (): StartAction | null => {
    if (!siteRead) return null;
    if (!inv.hasCompare && !inv.hasAlternatives && rival)
      return { key: "gap", title: `Publish a ${brand} vs ${rival.name} page`, why: `No comparison or alternatives page ${checked}${rates ? `; ${rates}` : ""}.`, href: "#content", cta: "See the content gaps" };
    const pricingQs = m.prompts.filter((p) => p.intent === "pricing").length;
    const missing: [boolean | number | undefined, string, string][] = [
      [inv.hasPricing, "Publish a clear pricing page", pricingQs ? `No pricing page ${checked}, and ${pricingQs} of your ${m.prompts.length} buyer questions ask about price.` : `No pricing page ${checked}.`],
      [inv.hasFaq, "Answer your buyers' questions on your site", `No FAQ or question-led page ${checked}.`],
      [inv.hasCaseStudies, "Publish a customer story", `No case studies or customer pages ${checked}.`],
      [inv.hasAbout, "Publish an about page", `No about or company page ${checked}.`],
    ];
    // The first missing page whose advice isn't already a card (plan task #1 is often the FAQ fix itself).
    const hit = missing.find(([ok, title]) => !ok && !said(title));
    return hit ? { key: "gap", title: hit[1], why: hit[2], href: "#content", cta: "See the content gaps" } : null;
  };
  const blocker = (): StartAction | null => {
    const t = v.tech.find((x) => x.status === "fail" && !x.hygiene);
    if (!t) return null;
    const fix = v.fixes.find((f) => f.id === TECH_FIX[t.id]);
    return { key: "blocker", title: fix?.title ?? `Fix: ${lcFirst(t.label)}`, why: firstSentence(t.detail) || `${t.label}: failed.`, href: "#technical", cta: "See the check" };
  };
  const review = (): StartAction | null => {
    const page = [...(m.outreach ?? [])].filter((o) => o.type === "review").sort((a, b) => b.citations - a.citations)[0];
    const dom = page ? { domain: page.domain, count: page.citations, engines: page.engines } : m.sources?.topDomains?.find((d) => d.type === "review");
    if (!dom) return null;
    return { key: "review", title: `Update your ${dom.domain} profile`, why: `${dom.domain} · cited ${dom.count}× by ${engineList(dom.engines)}`, href: "#sources", cta: "See the sources" };
  };

  const order: (() => StartAction | null)[] = isPro ? [pitch, fixkit, gap, blocker, review] : [gap, blocker, review, pitch];
  for (const make of order) {
    if (out.length >= 3) break;
    const a = make();
    // Never the same advice twice, whichever fix or check it came from (COVERS only knows today's fix ids).
    if (!a || blocked.has(a.key) || said(a.title)) continue;
    out.push(a);
    // One card per kind of work: a comparison draft and a "publish a vs page" gap are the same job.
    if (a.key === "fixkit") blocked.add("gap");
    if (a.key === "gap" && a.title.includes(" vs ")) blocked.add("fixkit");
    if (a.key === "blocker") blocked.add("review");
  }
  return out;
}
