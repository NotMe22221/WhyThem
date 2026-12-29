import { ARTICLES, PUBLIC_PAGES } from "@/lib/content-pages";
import { dollars } from "@/lib/ladder";
import { getSlots } from "@/lib/slots";
import { publishedBoards } from "@/lib/leaderboards";
import { TIERS } from "@/lib/pipeline/presets";
import { INDEPENDENCE, ONE_LINER, SITE_URL } from "@/lib/seo";
import { SUPPORT_EMAIL } from "@/lib/site";

/**
 * llms.txt (https://llmstxt.org): a plain summary for AI tools. Published as cheap hygiene only: no study so far
 * shows it changes what AI assistants cite or recommend (see DECISIONS.md #6).
 */
export async function GET() {
  const s = await getSlots();
  const boards = await publishedBoards();
  const link = (p: { path: string; title: string; llms?: string; summary?: string }) => `- [${p.title}](${SITE_URL}${p.path === "/" ? "/" : p.path})${p.llms || p.summary ? `: ${p.llms ?? p.summary}` : ""}`;
  const body = `# WhyThem

> ${ONE_LINER} Reports are one-time purchases, not subscriptions. ${INDEPENDENCE}

- Website: ${SITE_URL}/
- Launched: December 2026
${SUPPORT_EMAIL ? `- Contact: ${SUPPORT_EMAIL}\n` : ""}- Coverage: questions are asked in English from a US location.

## Prices (USD, one-time; early-buyer pricing rises $30 after every 10 reports sold, up to $500)

- Free check: $0 (5 buyer questions on ChatGPT and Perplexity)
- ${TIERS.snapshot.name}: ${dollars(s.snapshot.priceCents)} (30 questions, 5 engines)
- ${TIERS.pro.name}: ${dollars(s.pro.priceCents)} (50 questions, 6 engines; ChatGPT, Gemini and Perplexity asked 3 times each; free re-run)
- Done-for-you: ${dollars(s.dfy.priceCents)} (Pro Report plus written pages and pitches within 7 days)
- Agency packs: 3 reports ${dollars(TIERS.agency3.priceCents)}, 10 reports ${dollars(TIERS.agency10.priceCents)}, 25 reports ${dollars(TIERS.agency25.priceCents)}
- 7-day money-back guarantee on Snapshot and Pro reports

## Pages

${PUBLIC_PAGES.filter((p) => p.llms).map(link).join("\n")}
${ARTICLES.length ? `\n## Guides and research\n\n${ARTICLES.map(link).join("\n")}\n` : ""}${
    boards.length
      ? `\n## AI leaderboards (original data: which brands AI assistants recommend, by category)\n\n${boards.map((b) => `- [${b.category}](${SITE_URL}/ai-leaderboard/${b.slug})`).join("\n")}\n`
      : ""
  }`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" } });
}
