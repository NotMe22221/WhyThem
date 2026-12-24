/**
 * Cold-email drafts for /admin/prospects, built only from real data (a prospect's free check or a published
 * leaderboard). Pure, so the legal footer and the wording rules are unit-tested.
 *
 * Every draft ends with the footer LAUNCH_KIT §7 requires (CAN-SPAM, CASL): sender, physical postal address and an
 * opt-out. Without a postal address there are no drafts at all (the caller shows why), so nothing can go out without it.
 */
import type { StoredMetrics } from "@/lib/view";

export type Sender = { name: string; postalAddress: string | null; site: string };
export type Draft = { subject: string; body: string };
export type LbInfo = { leaderboard: string; category: string; rank: number; of: number; share: number; leader: string; leaderShare: number };

export const UNSUBSCRIBE_LINE = `Not relevant? Reply "unsubscribe" and I won't email you again.`;

export function footer(s: Sender & { postalAddress: string }) {
  const who = /whythem/i.test(s.name) ? s.name : `${s.name}, WhyThem`;
  return `${who} · ${s.site}\n${s.postalAddress}\n${UNSUBSCRIBE_LINE}`;
}

const firstName = (n: string | null) => (n ? n.split(/\s+/)[0] : "");
const greet = (n: string | null) => (firstName(n) ? `Hi ${firstName(n)},` : "Hi,");
const pc = (v: number) => `${Math.round(v * 100)}%`;
const withFooter = (s: Sender, d: Draft): Draft | null => (s.postalAddress ? { subject: d.subject, body: `${d.body}\n\n${footer({ ...s, postalAddress: s.postalAddress })}` } : null);

/** Leaderboard draft: leads with the share of answers (LAUNCH_KIT §7b), never a "#rank" in the subject. */
export function leaderboardDraft(p: { contactName: string | null; companyName: string | null; domain: string }, x: LbInfo, s: Sender): Draft | null {
  const brand = p.companyName ?? p.domain;
  const link = `${s.site}/ai-leaderboard/${x.leaderboard}`;
  return withFooter(s, {
    subject: `${brand} came up in ${pc(x.share)} of AI answers about ${x.category}`,
    body: `${greet(p.contactName)}

We asked ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews the questions buyers ask about ${x.category}, live, several times each.

${brand} came up in ${pc(x.share)} of answers. ${x.leader} came up in ${pc(x.leaderShare)}.

The full ranking, the pages AI cites and every question we asked:
${link}

If it's useful, the full report shows exactly which pages AI reads before it picks ${x.leader}, and what to fix to close the gap. Happy to send a free quick check for ${brand} too.`,
  });
}

type CheckMetrics = Pick<StoredMetrics, "site" | "overall" | "brands" | "prompts">;

/** The real numbers a free-check draft quotes (also shown on the prospect row). */
export function checkStats(m: CheckMetrics) {
  const total = m.overall.answersTotal;
  const mine = Math.round(m.overall.mentionRate * total);
  const top = m.brands.filter((b) => !b.isTarget)[0];
  const topN = top ? Math.round(top.mentionRate * total) : 0;
  return { total, mine, top: top?.name ?? null, topN, behind: !!top && topN > mine };
}

/** Personalised cold email built only from the prospect's real free-check result. */
export function checkDraft(p: { contactName: string | null; domain: string; segment?: string | null }, r: { id: string; accessToken: string }, m: CheckMetrics, s: Sender): Draft | null {
  const brand = m.site.brandName;
  const { total, mine, top, topN, behind } = checkStats(m);
  const lostPrompt = m.prompts.find((x) => !x.winnerIsTarget && x.winner)?.text ?? m.prompts[0]?.text;
  const link = `${s.site}/t/${r.id}?t=${r.accessToken}`;
  const hi = greet(p.contactName);
  const engines = `ChatGPT and Perplexity`;

  // Agencies: LAUNCH_KIT §7a shape. Their own result is the personal first line; one link, one ask, no prices
  // (prices only in the day-4 follow-up). The free report is their own trial on /agencies.
  if ((p.segment ?? "").toLowerCase().startsWith("agenc")) {
    return withFooter(s, {
      subject: `AI visibility reports under ${brand}'s brand`,
      body: `${hi}

I ran a free AI visibility check on ${brand}: ${engines} answered ${m.overall.promptsTotal} buyer questions, and ${brand} came up in ${mine} of ${total} answers${top ? `; ${top} came up in ${topN}` : ""}.

WhyThem does that under your logo for your clients: we ask five AI engines the questions their buyers ask, show who gets recommended instead and which pages the engines read, then rank the fixes. You sell it as your audit.

Your first report is free, under your logo, on a client you're pitching (sign up with your work email, no card): ${s.site}/agencies`,
    });
  }

  return withFooter(
    s,
    behind && top
      ? {
          subject: `${top} vs ${brand} in AI answers`,
          body: `${hi}

I asked ${engines} ${m.overall.promptsTotal} questions your buyers ask, like "${lostPrompt}".

${top} came up in ${topN} of ${total} answers. ${brand} came up in ${mine}.

Here's the full breakdown, with the answers and the pages the AI cited (free, no signup):
${link}

I built a tool that maps exactly which pages AI reads before recommending a competitor, and what to fix. Happy to walk you through it if useful.`,
        }
      : {
          subject: `${brand} in ChatGPT and Perplexity answers`,
          body: `${hi}

I asked ${engines} ${m.overall.promptsTotal} questions your buyers ask. ${brand} came up in ${mine} of ${total} answers${top ? `, ahead of ${top} (${topN})` : ""}. Nice.

Here's what the AI actually said, and the pages it cited (free, no signup):
${link}

Worth checking whether that holds on Gemini, Claude and Google's AI Overviews too. That's what the full report covers.`,
        },
  );
}
