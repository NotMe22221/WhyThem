/**
 * "Copy as AI-agent prompt" and "Download fixes (.md)": each fix in a paid report as a self-contained prompt the
 * customer pastes into Claude, ChatGPT, Cursor, Claude Code or Codex to do that fix on their own site.
 *
 * Pure (unit-tested in tests/fix-prompt.test.ts). Everything a prompt states comes from the stored report: the measured
 * numbers, the questions and pages involved, the fix's own steps and the fix kit's drafted copy, verbatim. No marketing
 * text; a white-label report never names WhyThem (the agency's name stands in for the re-run).
 */
import type { Fix } from "@/lib/analysis/recommendations";
import { pitchableListicles } from "@/lib/analysis/recommendations";
import { firstFix } from "@/lib/plan";
import { engineName, pitchFor, reportExtras, sortEngines, type Headline } from "@/lib/report-numbers";
import type { ViewReport } from "@/lib/view";

/** Paid reports get prompts and the .md download; free checks (teasers) don't. */
export const hasFixPrompts = (kind: string) => kind === "snapshot" || kind === "pro";

type Kit = NonNullable<ViewReport["fixkit"]>;

/** The FAQ draft as the report's fix kit shows it (shared with FixKitView so "verbatim" stays true). */
export function faqText(kit: Pick<Kit, "faq">): string {
  return kit.faq.map((f) => `Q: ${f.q}\nA: ${f.a}`).join("\n\n");
}

/** The comparison page outline as the report's fix kit shows it. Empty when the kit has none. */
export function comparisonText(kit: Pick<Kit, "comparisonPage">): string {
  const cp = kit.comparisonPage;
  if (!cp) return "";
  return `# ${cp.h1}\n\n${cp.intro}\n\n| Feature | Us | Them |\n|---|---|---|\n${cp.rows.map((r) => `| ${r.feature} | ${r.us} | ${r.them} |`).join("\n")}\n\n## Who should choose which\n${cp.whoShouldChoose}\n\n${cp.faq.map((f) => `**${f.q}**\n${f.a}`).join("\n\n")}`;
}

/** A Markdown code fence that can't be closed early by backticks inside `text`. */
export function fenced(text: string, lang = "text"): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((m) => m.length));
  const f = "`".repeat(longest + 1);
  return `${f}${lang}\n${text.replace(/\s+$/, "")}\n${f}`;
}

const pc = (x: number | null | undefined) => (x == null ? "—" : `${Math.round(x * 100)}%`);

/** Fixes that are done off the customer's site (pitches, profiles, threads, videos): the agent prepares, never sends. */
const OFF_SITE = new Set(["listicle-gap", "review-sites", "reddit", "brand-mentions", "wikipedia", "youtube"]);

/** Fix ids whose how-to points at a list in the report ("section 5"): the prompt carries that list itself. */
const LISTED: Record<string, true> = { "listicle-gap": true, "review-sites": true, reddit: true, faq: true, "branded-negative": true, youtube: true };

/** Plan order: plan task 1 (firstFix) leads the first 30 days, then 30/60/90 in report order (lib/plan buildPlan). */
export function fixesInPlanOrder<F extends { phase: number }>(fixes: readonly F[]): { fix: F; phase: 30 | 60 | 90 }[] {
  const first = firstFix(fixes);
  const phaseOf = (f: F) => (f === first ? 30 : f.phase);
  return ([30, 60, 90] as const).flatMap((phase) => fixes.filter((f) => phaseOf(f) === phase).map((fix) => ({ fix, phase })));
}

/** Report-relative pointers ("section 5", "drafts in the Fix kit") rewritten for a reader who only has the prompt. */
export function standaloneText(text: string, opts: { hasDraft: boolean; hasList: boolean; listWhere?: "above" | "below" }): string {
  const listed = `listed ${opts.listWhere ?? "above"}`;
  return text
    .replace(/\s*\((?:drafts?|outline|snippet) in the Fix kit\)/gi, opts.hasDraft ? " (draft below)" : "")
    .replace(/\s*\(section \d+\)/gi, opts.hasList ? ` (${listed})` : "")
    .replace(/\bin section \d+\b/gi, opts.hasList ? listed : "from the report");
}

export type FixPromptContext = {
  brand: string;
  domain: string;
  category: string;
  /** "December 21, 2026" */
  date: string;
  /** The assistants asked: "ChatGPT, Gemini, Perplexity and Claude" (the live web answer isn't one). */
  engines: string;
  /** The report also has live web answers (counted in `answers`). */
  webAnswers: boolean;
  questions: number;
  answers: number;
  mentionRate: number;
  sov: number | null;
  leader: { name: string; mentionRate: number; sov: number } | null;
  /** Questions that don't name the brand (exact leader rate only when the report has answer stats). */
  unbranded: Headline["unbranded"];
  /** White-label: the agency's name ("" when none) and never a WhyThem mention. */
  whiteLabel: { agencyName: string } | null;
  r: ViewReport;
};

export function fixPromptContext(r: ViewReport, headline?: Headline | null): FixPromptContext {
  const m = r.metrics;
  const me = m.brands.find((b) => b.isTarget);
  const leader = m.brands.filter((b) => !b.isTarget).sort((a, b) => b.sov - a.sov)[0];
  const usable = m.usableEngines ?? [];
  const names = [...new Set(sortEngines(usable.filter((e) => e !== "web_answer")).map(engineName))];
  return {
    brand: m.site.brandName,
    domain: r.domain,
    category: m.site.category,
    date: new Date(r.completedAt ?? r.createdAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }),
    engines: names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "AI assistants"),
    webAnswers: usable.includes("web_answer"),
    questions: m.overall.promptsTotal,
    answers: m.overall.answersTotal,
    mentionRate: m.overall.mentionRate,
    sov: me?.sov ?? null,
    leader: leader ? { name: leader.name, mentionRate: leader.mentionRate, sov: leader.sov } : null,
    unbranded: headline?.unbranded ?? null,
    whiteLabel: r.whiteLabel ? { agencyName: r.whiteLabel.agencyName?.trim() ?? "" } : null,
    r,
  };
}

type Block = { title: string; lines: string[] } | { title: string; draft: string; lang?: string };

/** The measured facts, pages and questions behind one fix, and the fix kit's drafted copy for it. Only stored data. */
function evidenceFor(fix: Fix, c: FixPromptContext): { facts: string[]; lists: Block[]; drafts: Block[]; checks: string[] } {
  const { r, brand, domain } = c;
  const m = r.metrics;
  const x = reportExtras(m);
  const kit = r.fixkit;
  const brandName = (k: string) => m.brands.find((b) => b.key === k)?.name ?? k;
  const share = m.sources?.share ?? {};
  const facts: string[] = [];
  const lists: Block[] = [];
  const drafts: Block[] = [];
  const checks: string[] = [];
  const page = (o: { url: string; title?: string; citations: number; competitorsMentioned?: string[] }) => {
    const rivals = (o.competitorsMentioned ?? []).map(brandName);
    return `${o.title ? `"${o.title}" ` : ""}${o.url} (cited ${o.citations}×${rivals.length ? `; mentions ${rivals.join(", ")} but not ${brand}` : ""})`;
  };
  /** A source type's share of citations, unless the fix's own "why" already says it. */
  const shareFact = (k: string, label: string) => {
    const v = share[k];
    if (v && !fix.why.includes(pc(v))) facts.push(`${label} were ${pc(v)} of the pages AI cited.`);
  };
  const tech = (id: string) => {
    const t = r.tech.find((t) => t.id === id);
    if (t) facts.push(`Technical check "${t.label}": ${t.status === "fail" ? "failed" : t.status === "pass" ? "passed" : "not checked"}. ${t.detail}`.trim());
  };
  // Questions that don't name the brand, where it showed up least (lowest share of answers first).
  const missed = (n: number) =>
    m.prompts
      .filter((p) => p.intent !== "branded")
      .map((p) => {
        const cells = Object.entries(p.perEngine).filter(([e]) => (m.usableEngines ?? []).includes(e));
        const k = cells.reduce((a, [, v]) => a + v.mentioned, 0);
        const t = cells.reduce((a, [, v]) => a + v.total, 0);
        return { p, k, t };
      })
      .filter((q) => q.t > 0 && q.k / q.t < 0.5)
      .sort((a, b) => a.k / a.t - b.k / b.t || b.t - a.t)
      .slice(0, n)
      .map(({ p, k, t }) => `"${p.text}": ${brand} in ${k} of ${t} answers${p.winner && !p.winnerIsTarget ? `; most mentioned: ${p.winner}` : ""}`);

  switch (fix.id) {
    case "listicle-gap": {
      const rows = pitchableListicles(x.outreach).slice(0, 8);
      if (rows.length) lists.push({ title: `"Best of" pages AI cited that leave ${brand} out`, lines: rows.map(page) });
      if (kit?.pitchEmails.length) {
        const by = pitchFor(rows, kit.pitchEmails);
        kit.pitchEmails.forEach((e, i) => {
          const url = [...by.entries()].find(([, n]) => n === i)?.[0];
          drafts.push({ title: `Drafted pitch email: ${e.to}${url ? ` (${url})` : ""}`, draft: `Subject: ${e.subject}\n\n${e.body}` });
        });
      }
      checks.push(`Keep a list of each page pitched, the date and the reply; when a page adds ${brand}, note it.`);
      break;
    }
    case "review-sites": {
      const rows = x.outreach.filter((o) => o.type === "review").slice(0, 8);
      shareFact("review", "Review sites");
      if (rows.length) lists.push({ title: "Review pages AI cited", lines: rows.map(page) });
      checks.push(`Each profile is claimed, complete and consistent with ${domain} (name, description, pricing, category).`);
      break;
    }
    case "reddit": {
      const rows = x.outreach.filter((o) => o.type === "reddit").slice(0, 8);
      shareFact("reddit", "Reddit threads");
      if (rows.length) lists.push({ title: "Reddit threads AI cited", lines: rows.map(page) });
      if (kit?.redditGuide.length) drafts.push({ title: "Drafted Reddit participation guide", draft: kit.redditGuide.map((g) => `• ${g}`).join("\n") });
      const plan = (kit?.contentPlan ?? []).filter((p) => p.channel === "Reddit");
      if (plan.length) drafts.push({ title: "Reddit items from the drafted content plan", draft: plan.map((p) => `Week ${p.week}: ${p.title}\n  ${p.angle}${p.question ? `\n  Targets: "${p.question}"` : ""}`).join("\n") });
      checks.push("Every reply answers the actual question and says you work at the company.");
      break;
    }
    case "brand-mentions": {
      if (c.leader && c.sov != null) facts.push(`Share of voice (share of all tracked-brand mentions): ${c.leader.name} ${pc(c.leader.sov)}, ${brand} ${pc(c.sov)}.`);
      checks.push("Keep a list of the mentions earned (site, URL, date).");
      break;
    }
    case "wikipedia": {
      shareFact("wikipedia", "Wikipedia/Wikidata pages");
      checks.push(`The Wikidata item lists ${domain} as the official website and matches the facts on the site.`);
      break;
    }
    case "youtube": {
      shareFact("youtube", "YouTube videos");
      const rows = x.outreach.filter((o) => o.type === "youtube").slice(0, 8);
      if (rows.length) lists.push({ title: "YouTube videos AI cited", lines: rows.map(page) });
      const plan = (kit?.contentPlan ?? []).filter((p) => p.channel === "YouTube");
      if (plan.length) drafts.push({ title: "YouTube items from the drafted content plan", draft: plan.map((p) => `Week ${p.week}: ${p.title}\n  ${p.angle}${p.question ? `\n  Targets: "${p.question}"` : ""}`).join("\n") });
      checks.push("Each video's title and description use the buyer question it answers.");
      break;
    }
    case "bing": {
      const e = m.engines["chatgpt_app"] ?? m.engines["chatgpt_api"];
      if (e) facts.push(`ChatGPT mentioned ${brand} in ${pc(e.mentionRate)} of its answers.`);
      checks.push(`In Bing Webmaster Tools, URL Inspection shows the homepage, pricing, product and comparison pages of ${domain} as indexed.`);
      break;
    }
    case "robots-oai":
    case "robots-pplx":
    case "robots-claude": {
      const id = fix.id === "robots-oai" ? "oai-searchbot" : fix.id === "robots-pplx" ? "perplexitybot" : "claudebot";
      tech(id);
      const bot = fix.id === "robots-oai" ? "OAI-SearchBot" : fix.id === "robots-pplx" ? "PerplexityBot" : "Claude-SearchBot";
      checks.push(`https://${domain}/robots.txt no longer disallows ${bot} for the key pages (test the rules, e.g. in Google Search Console's robots.txt report or any robots.txt tester).`);
      break;
    }
    case "indexing": {
      tech("googlebot");
      tech("snippets");
      checks.push("The page source and the X-Robots-Tag response header of each key page have no noindex, nosnippet or max-snippet:0, and robots.txt doesn't disallow Googlebot.");
      break;
    }
    case "js-render": {
      tech("js");
      checks.push(`curl https://${domain}/ (no JavaScript) returns the headline and product copy in the HTML.`);
      break;
    }
    case "facts": {
      if (x.factErrors.length)
        lists.push({
          title: "What AI got wrong, and what the site says",
          lines: x.factErrors.map(
            (f) => `${engineName(f.engine)} said: "${f.claim}". Correct: ${f.truth}${f.siteQuote ? ` (the site says: "${f.siteQuote}"${f.siteUrl ? ` on ${f.siteUrl}` : ""})` : ""}`,
          ),
        });
      if (kit?.factsPage) drafts.push({ title: `Drafted "${brand} at a glance" facts page`, draft: kit.factsPage, lang: "markdown" });
      checks.push("The facts page is live, linked from the footer or About page, and every fact on it matches the rest of the site.");
      break;
    }
    case "comparison-pages": {
      if (c.leader) facts.push(`${c.leader.name} is the competitor AI mentioned most (${pc(c.leader.mentionRate)} of answers vs ${pc(c.mentionRate)} for ${brand}).`);
      const qs = missed(5);
      if (qs.length) lists.push({ title: `Buyer questions where ${brand} was mentioned least`, lines: qs });
      if (kit) {
        const comp = comparisonText(kit);
        if (comp) drafts.push({ title: "Drafted comparison page outline", draft: comp, lang: "markdown" });
      }
      checks.push("The comparison page is live at a stable URL, linked from the main navigation or product page, and in the sitemap.");
      break;
    }
    case "faq": {
      const qs = missed(12);
      if (qs.length) lists.push({ title: `Buyer questions where ${brand} was mentioned least`, lines: qs });
      if (kit?.faq.length) drafts.push({ title: "Drafted answers to the buyer questions", draft: faqText(kit) });
      if (kit?.faqJsonLd) drafts.push({ title: "FAQPage structured data (optional; only if the questions and answers above are on the page word for word)", draft: kit.faqJsonLd, lang: "json" });
      checks.push("Each question is a heading on the site with its answer right under it, and those pages are in the sitemap.");
      break;
    }
    case "stats-quotes": {
      const thin = m.site.pages.filter((p) => p.words > 150 && p.stats < 2);
      if (thin.length) lists.push({ title: "Key pages with almost no statistics", lines: thin.map((p) => `${p.url}: ${p.words} words, ${p.stats} statistic${p.stats === 1 ? "" : "s"}`) });
      checks.push("Every number added has a source the reader can check (your own data, a named customer or a linked study).");
      break;
    }
    case "branded-negative": {
      const quotes = (m.quotes?.aboutYou ?? []).filter((q) => q.sentiment < 0).slice(0, 6);
      if (quotes.length) lists.push({ title: `What AI said about ${brand} (negative quotes)`, lines: quotes.map((q) => `${engineName(q.engine)}, asked "${q.prompt}": "${q.quote}"`) });
      checks.push("Each criticism has a clear, factual answer on the site (pricing, changelog, support policy).");
      break;
    }
    case "schema": {
      tech("schema");
      if (kit?.orgJsonLd) drafts.push({ title: "Drafted Organization JSON-LD", draft: kit.orgJsonLd, lang: "json" });
      checks.push("The homepage's JSON-LD validates in the Schema Markup Validator (validator.schema.org) and matches the visible page.");
      break;
    }
    case "llms-txt": {
      if (m.site.pages.length) lists.push({ title: "Key pages the report checked", lines: m.site.pages.map((p) => `${p.url}${p.title ? ` (${p.title})` : ""}`) });
      checks.push(`https://${domain}/llms.txt loads as plain text and every link in it works.`);
      break;
    }
  }
  return { facts, lists, drafts, checks };
}

/** The self-contained prompt for one fix. */
export function buildFixPrompt(c: FixPromptContext, fix: Fix): string {
  const { brand, domain } = c;
  const off = OFF_SITE.has(fix.id);
  const ev = evidenceFor(fix, c);
  const opts = { hasDraft: ev.drafts.length > 0, hasList: LISTED[fix.id] === true && ev.lists.length > 0 };
  // Lists come after "why" and before "what to do"; drafts come last.
  const why = standaloneText(fix.why, { ...opts, listWhere: "below" });
  const how = standaloneText(fix.how, opts);
  const report = c.whiteLabel ? "an AI visibility report" : "a WhyThem AI visibility report";
  const out: string[] = [];

  out.push(
    `I want AI assistants (${c.engines}) to mention and recommend ${brand} (${domain}${c.category ? `, ${c.category}` : ""}) more often. Help me with one fix from ${report} dated ${c.date}.`,
    "",
    `## The fix: ${fix.title}`,
    `${fix.impact} impact, ${fix.effort.toLowerCase()} effort.`,
    "",
    "## What the report measured",
  );
  const measured: string[] = [];
  measured.push(
    `Across ${c.answers} AI answers to ${c.questions} buyer questions, ${brand} was mentioned in ${pc(c.mentionRate)} of answers${
      c.leader && c.leader.mentionRate > c.mentionRate ? `; ${c.leader.name}, the competitor mentioned most, in ${pc(c.leader.mentionRate)}` : ""
    }.`,
  );
  const u = c.unbranded;
  if (u && u.questions > 0)
    measured.push(
      `On the ${u.questions} questions that don't name ${brand}, it was mentioned in ${pc(u.mentionRate)} of answers${u.leader && u.leader.rate > u.mentionRate ? ` (${u.leader.name}: ${pc(u.leader.rate)})` : ""}.`,
    );
  measured.push(why, ...ev.facts);
  out.push(...measured.map((s) => `- ${s}`));

  for (const l of ev.lists) {
    if (!("lines" in l)) continue;
    out.push("", `### ${l.title}`, ...l.lines.map((s) => `- ${s}`));
  }

  out.push("", "## What to do", how);
  if (off) {
    out.push(
      "",
      `This fix happens off ${domain}. Prepare everything I need (shortlists, profile text, drafts, replies) so I can review it and do the sending or posting myself.`,
    );
  } else {
    out.push(
      "",
      `If you can work in my site's code or CMS, make the change there. If not, give me the exact text or code to paste and tell me where it goes on ${domain}.`,
    );
  }

  if (ev.drafts.length) {
    out.push("", "## Drafted copy from the report", "Use it as the starting point. It was drafted from the site's own facts: check each claim against the site before using it.");
    for (const d of ev.drafts) if ("draft" in d) out.push("", `### ${d.title}`, fenced(d.draft, d.lang));
  }

  out.push(
    "",
    "## Rules",
    `- First look at the relevant parts of my site${ev.lists.length ? " and the items listed above" : ""}, then tell me your plan before changing anything.`,
    "- Show me every change (a diff or the full new text) before applying it, and wait for my OK.",
    "- Don't invent facts, claims, customers, numbers, prices, awards or reviews. Use only what's on my site or what I tell you; if something can't be confirmed, mark it [CHECK] and ask me.",
    "- Keep existing URLs working: don't rename, move or delete pages. Propose the URL for any new page.",
    ...(off ? ["- Don't send, post or publish anything for me, and be open that I work at " + brand + " wherever it applies."] : []),
    "- Ask me if something is unclear or you need access you don't have.",
  );

  const rerun = c.whiteLabel
    ? c.whiteLabel.agencyName
      ? `ask ${c.whiteLabel.agencyName} to re-run the AI visibility check for ${domain}`
      : `re-run the AI visibility check for ${domain}`
    : `re-run the WhyThem check for ${domain} (your report's included re-run, if you have one)`;
  out.push(
    "",
    "## How to check it worked",
    ...ev.checks.map((s) => `- ${s}`),
    `- Once the work is live and has had a few weeks to be picked up, ${rerun} and compare with this report: ${brand} was mentioned in ${pc(c.mentionRate)} of answers${c.leader && c.leader.mentionRate > c.mentionRate ? ` (${c.leader.name}: ${pc(c.leader.mentionRate)})` : ""}. AI answers vary between runs, so compare the rates, not single answers.`,
  );
  return out.join("\n");
}

/** Prompts for every fix of a paid report, by fix id. Empty for a free check. */
export function fixPrompts(r: ViewReport, headline?: Headline | null): Record<string, string> {
  if (!hasFixPrompts(r.kind)) return {};
  const c = fixPromptContext(r, headline);
  return Object.fromEntries(r.fixes.map((f) => [f.id, buildFixPrompt(c, f)]));
}

/** "whythem-fixes-acme.com-2026-12-21.md"; white-label: "fixes-acme.com-2026-12-21.md". */
export function fixesFilename(r: Pick<ViewReport, "domain" | "completedAt" | "createdAt" | "whiteLabel">): string {
  const day = new Date(r.completedAt ?? r.createdAt).toISOString().slice(0, 10);
  const slug = r.domain.replace(/[^a-z0-9.-]/gi, "-");
  return `${r.whiteLabel ? "" : "whythem-"}fixes-${slug}-${day}.md`;
}

/** One Markdown file: every fix in plan order with its numbers, steps, drafted copy and AI-agent prompt. */
export function fixesMarkdown(r: ViewReport, headline?: Headline | null): string {
  const c = fixPromptContext(r, headline);
  const ordered = fixesInPlanOrder(r.fixes);
  const out: string[] = [
    `# ${c.brand} (${c.domain}): AI visibility fixes`,
    "",
    `From ${c.whiteLabel ? (c.whiteLabel.agencyName ? `${c.whiteLabel.agencyName}'s AI visibility report` : "the AI visibility report") : "the WhyThem AI visibility report"} dated ${c.date}: ${c.answers} AI answers to ${c.questions} buyer questions from ${c.engines}${c.webAnswers ? ", plus live web answers" : ""}. ${c.brand} was mentioned in ${pc(c.mentionRate)} of answers${c.leader && c.leader.mentionRate > c.mentionRate ? `; ${c.leader.name}, the competitor mentioned most, in ${pc(c.leader.mentionRate)}` : ""}.`,
    "",
    `${ordered.length} fix${ordered.length === 1 ? "" : "es"} in priority order (the order of the action plan). Each one ends with a prompt you can paste into Claude, ChatGPT, Cursor, Claude Code or Codex to do it.`,
  ];
  ordered.forEach(({ fix, phase }, i) => {
    const prompt = buildFixPrompt(c, fix);
    const ev = evidenceFor(fix, c);
    const opts = { hasDraft: ev.drafts.length > 0, hasList: LISTED[fix.id] === true && ev.lists.length > 0 };
    out.push("", "---", "", `## ${i + 1}. ${fix.title}`, "", `First ${phase} days · ${fix.impact} impact · ${fix.effort} effort`, "", "### Why");
    out.push(standaloneText(fix.why, { ...opts, listWhere: "below" }));
    if (ev.facts.length) out.push("", ...ev.facts.map((s) => `- ${s}`));
    for (const l of ev.lists) if ("lines" in l) out.push("", `**${l.title}**`, "", ...l.lines.map((s) => `- ${s}`));
    out.push("", "### Steps", standaloneText(fix.how, opts));
    if (ev.drafts.length) {
      out.push("", "### Drafted copy");
      for (const d of ev.drafts) if ("draft" in d) out.push("", `**${d.title}**`, "", fenced(d.draft, d.lang));
    }
    out.push("", "### AI-agent prompt", "", fenced(prompt, "text"));
  });
  out.push("");
  return out.join("\n");
}
