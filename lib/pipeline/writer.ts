import "server-only";
import { z } from "zod";
import { structured } from "@/lib/llm";
import type { BrandProfile } from "./site";
import type { Metrics } from "@/lib/analysis/scoring";
import type { Fix, OutreachTarget } from "@/lib/analysis/recommendations";
import { ENGINE_LABELS, type EngineId } from "@/lib/engines/types";
import { engineCoverage, withCoverage } from "@/lib/analysis/coverage";

/* ---------- Factual audit (Pro) ---------- */
const AuditSchema = z.object({
  checks: z.array(
    z.object({
      claim: z.string(),
      verdict: z.enum(["correct", "incorrect", "outdated", "unverifiable"]),
      correctFact: z.string().nullable().default(null),
      sourceUrl: z.string().nullable().default(null),
      confidence: z.number().min(0).max(1).default(0.5),
    }),
  ),
});
export type FactError = { claim: string; truth: string; engine: string; sourceUrl: string | null };

export async function factAudit(
  profile: BrandProfile,
  claimsByEngine: Record<string, string[]>,
  reportId: string,
): Promise<FactError[]> {
  if (!profile.keyFacts.length) return [];
  const errors: FactError[] = [];
  for (const [engine, claimsRaw] of Object.entries(claimsByEngine)) {
    const claims = [...new Set(claimsRaw)].slice(0, 15);
    if (!claims.length) continue;
    const r = await structured({
      schema: AuditSchema,
      name: "fact_audit",
      reportId,
      system:
        "You check claims an AI assistant made about a company against facts from the company's own website. Be conservative: mark 'incorrect' only when the site clearly contradicts the claim. Mark 'unverifiable' when the site doesn't address it.",
      user: `Company: ${profile.brandName}\nFacts from the company's site: ${JSON.stringify(profile.keyFacts)}\nClaims made by ${ENGINE_LABELS[engine as EngineId]?.label ?? engine}: ${JSON.stringify(claims)}\nReturn JSON {"checks":[{claim, verdict, correctFact, sourceUrl, confidence}]}`,
    });
    for (const c of r?.checks ?? []) {
      if ((c.verdict === "incorrect" || c.verdict === "outdated") && c.confidence >= 0.8 && c.correctFact) {
        errors.push({ claim: c.claim, truth: c.correctFact, engine, sourceUrl: c.sourceUrl });
      }
    }
  }
  return errors.slice(0, 12);
}

/* ---------- Fix kit (Pro) ---------- */
const FixKitSchema = z.object({
  faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
  comparisonPage: z
    .object({
      h1: z.string(),
      intro: z.string(),
      rows: z.array(z.object({ feature: z.string(), us: z.string(), them: z.string() })).default([]),
      whoShouldChoose: z.string(),
      faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
    })
    .nullable()
    .default(null),
  factsPage: z.string().default(""),
  pitchEmails: z.array(z.object({ to: z.string(), subject: z.string(), body: z.string() })).default([]),
  redditGuide: z.array(z.string()).default([]),
  contentPlan: z
    .array(
      z.object({
        week: z.number().int().min(1).max(4),
        channel: z.enum(["LinkedIn", "X", "Reddit", "YouTube", "Blog"]),
        title: z.string(),
        angle: z.string(),
        question: z.string().default(""),
      }),
    )
    .default([]),
});
export type FixKit = z.infer<typeof FixKitSchema> & { faqJsonLd?: string; orgJsonLd?: string };

export async function writeFixKit(args: {
  profile: BrandProfile;
  domain: string;
  topCompetitors: string[];
  missedPrompts: string[];
  outreach: OutreachTarget[];
  factErrors: FactError[];
  reportId: string;
}): Promise<FixKit | null> {
  const { profile } = args;
  const listicles = args.outreach.filter((o) => o.type === "listicle").slice(0, 3);
  const reddit = args.outreach.filter((o) => o.type === "reddit").slice(0, 3);
  const kit = await structured({
    schema: FixKitSchema,
    name: "fix_kit",
    reportId: args.reportId,
    maxOutputTokens: 8000,
    system:
      "You are a senior content strategist who specializes in getting brands recommended by AI assistants. Write practical, honest, ready-to-use assets. Ground every claim in the provided site facts; never invent statistics, customers, awards or prices. Plain, specific language. No hype words.",
    user: `Brand profile: ${JSON.stringify(profile).slice(0, 5000)}
Top competitors recommended instead: ${args.topCompetitors.join(", ")}
Buyer questions where the brand was absent: ${JSON.stringify(args.missedPrompts.slice(0, 12))}
Most-cited listicles that mention competitors but not the brand: ${JSON.stringify(listicles.map((l) => ({ title: l.title, url: l.url })))}
Reddit threads cited: ${JSON.stringify(reddit.map((r) => r.url))}
Factual errors AI made: ${JSON.stringify(args.factErrors)}
Write JSON with:
- faq: 8 {q,a} answering the missed buyer questions from the brand's perspective, 40–80 words each, each with ≥1 concrete fact from the profile.
- comparisonPage: {h1, intro (2 sentences), rows[{feature, us, them}] using only known facts ("—" if unknown), whoShouldChoose (honest), faq[3]} for "${profile.brandName} vs ${args.topCompetitors[0] ?? "alternatives"}".
- factsPage: markdown "${profile.brandName} at a glance" page (what it is, who it's for, pricing summary, key features, founded/HQ if known, links).
- pitchEmails: one per listicle above {to: article title, subject, body ≤120 words, use {author_first_name}}.
- redditGuide: 5 short rules + 2 example helpful replies (as strings).
- contentPlan: a 4-week social & community plan, 3 items per week (12 total) {week 1–4, channel LinkedIn|X|Reddit|YouTube|Blog, title (the post/video/thread), angle (1–2 sentences: what to say and which fact to use), question (the buyer question it targets, from the list above)}. Favour channels AI engines cite (Reddit threads, YouTube comparisons, blog/comparison posts). Each item must be genuinely useful to a buyer, not an ad; Reddit items are helpful answers with disclosed affiliation.`,
  });
  if (!kit) return null;
  const faqJsonLd = JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: kit.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
    null,
    2,
  );
  const orgJsonLd = JSON.stringify(
    { "@context": "https://schema.org", "@type": "Organization", name: profile.brandName, url: `https://${args.domain}`, description: profile.oneLiner },
    null,
    2,
  );
  return { ...kit, faqJsonLd, orgJsonLd };
}

/* ---------- Executive summary ---------- */
const SummarySchema = z.object({ headline: z.string(), summary: z.string() });

export async function writeSummary(
  brandName: string,
  metrics: Metrics,
  fixes: Fix[],
  outreachCount: number,
  factErrors: number,
  reportId: string,
): Promise<{ headline: string; summary: string }> {
  const fallback = templateSummary(brandName, metrics, fixes, outreachCount);
  // Only engines that produced answers go to the model: an unavailable engine must never read as "0%".
  const coverage = engineCoverage(metrics.engines);
  const r = await structured({
    schema: SummarySchema,
    name: "summary",
    reportId,
    system:
      "You write the executive summary of an AI search visibility report for a busy founder. Plain English, specific numbers, no hype, no promises about rankings or traffic. headline ≤ 12 words; summary 4–5 sentences. Terminology: mention rate = share of AI *answers* that mention the brand (say \"mentioned in 80% of ChatGPT answers\", never \"80% of mentions\"); share of voice = share of all brand mentions. Only state facts present in the data. If the sample is small (fewer than 20 answers), say it is a quick check. Only discuss the engines listed in perEngineMentionRate; never describe any other engine as 0% or as not mentioning the brand (a separate sentence about engines without data is added automatically).",
    user: JSON.stringify({
      brand: brandName,
      score: metrics.score,
      grade: metrics.grade,
      perEngineMentionRate: coverage.mentionRates,
      topCompetitors: metrics.brands.filter((b) => !b.isTarget).slice(0, 3).map((b) => ({ name: b.name, sov: Math.round(b.sov * 100) + "%" })),
      yourSov: Math.round(metrics.overall.sov * 100) + "%",
      promptsWon: `${metrics.overall.promptsWon}/${metrics.overall.promptsTotal}`,
      outreachTargets: outreachCount,
      factErrors,
      topFixes: fixes.slice(0, 3).map((f) => f.title),
    }),
  });
  const out = r ?? fallback;
  return { ...out, summary: withCoverage(out.summary, metrics.engines) };
}

export function templateSummary(brandName: string, m: Metrics, fixes: Fix[], outreachCount: number) {
  const top = m.brands.filter((b) => !b.isTarget)[0];
  const me = m.brands.find((b) => b.isTarget);
  const ratio = top && me && me.sov > 0 ? top.sov / me.sov : null;
  const headline = top
    ? ratio && ratio >= 1.5
      ? `AI recommends ${top.name} ${ratio.toFixed(ratio >= 10 ? 0 : 1)}× more often than you`
      : me && me.sov >= top.sov
        ? `${brandName} leads AI recommendations in its category`
        : `AI mostly recommends ${top.name} instead of ${brandName}`
    : `How AI assistants see ${brandName}`;
  const summary = `Across ${m.overall.answersTotal} AI answers to ${m.overall.promptsTotal} buyer questions, ${brandName} was mentioned in ${Math.round(m.overall.mentionRate * 100)}% of answers and won ${m.overall.promptsWon} question${m.overall.promptsWon === 1 ? "" : "s"}. ${top ? `${top.name} took ${Math.round(top.sov * 100)}% share of voice versus your ${Math.round((me?.sov ?? 0) * 100)}%.` : ""} We found ${outreachCount} frequently cited page${outreachCount === 1 ? "" : "s"} that mention competitors but not you. ${fixes[0] ? `Start with: ${fixes[0].title.charAt(0).toLowerCase() + fixes[0].title.slice(1)}.` : ""}`;
  return { headline, summary: summary.replace(/\s+/g, " ").trim() };
}
