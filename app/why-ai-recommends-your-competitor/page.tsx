import Link from "next/link";
import { Article } from "@/components/Article";
import { pageMeta } from "@/lib/seo";

const PATH = "/why-ai-recommends-your-competitor";
const TITLE = "Why does ChatGPT recommend my competitor? What the research says";
const DESCRIPTION =
  "ChatGPT usually recommends a competitor because the pages it reads when searching mention them more. What those pages are, what to check and what to fix first.";

export const metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: PATH });

const FAQ: [string, string][] = [
  [
    "Can anyone guarantee that ChatGPT will recommend my brand?",
    "No. Answers change from run to run and nobody controls what an engine writes. What you can influence is what the pages it reads say about you: lists, reviews, threads, videos and your own site. Treat any promise of guaranteed AI recommendations as a red flag.",
  ],
  [
    "Why does ChatGPT recommend my competitor but Perplexity recommends me?",
    "Each engine searches a different index and leans on different sites. Peec AI's analysis of 30 million cited sources (March 2026) found Wikipedia first on ChatGPT and Reddit first on Perplexity and Gemini, and G2 only in Perplexity's top five. So a brand that is strong on review sites can show up on one engine and not another.",
  ],
  [
    "How long does it take for changes to show up in AI answers?",
    "There is no fixed timeline. Engines that search the web can pick up a new or updated page as soon as it is indexed and ranks for the query, but Ahrefs' July 2026 experiment found citations were often temporary: about a quarter appeared once and never came back. Measure over several weeks and several runs, not one screenshot.",
  ],
  [
    "Is my competitor gaming AI search?",
    "Usually not. Large studies find the brands AI recommends are the ones mentioned most across the web, on YouTube and in third-party lists. A competitor that has spent years getting reviewed, listed and discussed will tend to show up, with or without any AI-specific work.",
  ],
  [
    "Will adding llms.txt or schema fix it?",
    "No published study shows that. SE Ranking found no link between llms.txt and AI citations across about 300,000 domains, and Ahrefs found no measurable citation lift from adding schema to 1,885 pages. Both are fine as hygiene, but they are not why a competitor is recommended.",
  ],
];

export default function WhyAiRecommendsYourCompetitor() {
  return (
    <Article
      path={PATH}
      eyebrow="Guide"
      title={TITLE}
      description={DESCRIPTION}
      updated="2026-12-23"
      published="2026-12-23"
      lead={
        <p>
          ChatGPT usually recommends a competitor because the pages it reads when it searches the web mention that competitor more often: third-party &ldquo;best X&rdquo;
          lists, review sites, Reddit threads and YouTube videos. It is rarely about anything on your homepage. In Ahrefs&apos; study of 750 buyer prompts, &ldquo;best X&rdquo;
          lists made up 43.8% of the pages ChatGPT cited, and across 75,000 brands, how often a brand is mentioned on the web and on YouTube tracked AI visibility far more
          closely than backlinks did.
        </p>
      }
      sources={[
        { label: "Ahrefs: “Best X” lists research (750 prompts, ChatGPT)", url: "https://ahrefs.com/blog/best-lists-research/", date: "December 2025" },
        { label: "Ahrefs: Top brand visibility factors in ChatGPT, AI Mode and AI Overviews (75k brands)", url: "https://ahrefs.com/blog/ai-brand-visibility-correlations", date: "December 2025" },
        {
          label: "SparkToro and Gumshoe: AIs are highly inconsistent when recommending brands",
          url: "https://sparktoro.com/blog/new-research-ais-are-highly-inconsistent-when-recommending-brands-or-products-marketers-should-take-care-when-tracking-ai-visibility/",
          date: "January 2026",
        },
        { label: "Peec AI: Top domains cited by AI search (30M sources)", url: "https://peec.ai/blog/top-domains-cited-by-ai-search-analysis-based-on-30m-sources", date: "March 2026" },
        { label: "Profound: AI platform citation patterns (680M citations)", url: "https://www.tryprofound.com/blog/ai-platform-citation-patterns", date: "June 2025, updated August 2025" },
        { label: "Seer Interactive: 87% of SearchGPT citations match Bing's top results", url: "https://www.seerinteractive.com/insights/87-percent-of-searchgpt-citations-match-bings-top-results", date: "February 2025" },
        { label: "TechCrunch: Anthropic appears to be using Brave to power web searches for Claude", url: "https://techcrunch.com/2025/03/21/anthropic-appears-to-be-using-brave-to-power-web-searches-for-its-claude-chatbot/", date: "March 2025" },
        { label: "Vercel: The rise of the AI crawler", url: "https://vercel.com/blog/the-rise-of-the-ai-crawler", date: "December 2024" },
        { label: "OpenAI: Overview of OpenAI crawlers", url: "https://developers.openai.com/api/docs/bots", date: "accessed December 2026" },
        { label: "Ahrefs: Self-promotional content works, until it backfires (AI SEO experiment)", url: "https://ahrefs.com/blog/self-promotional-content-ai-seo-experiment/", date: "July 2026" },
        { label: "SE Ranking: LLMs.txt study (~300,000 domains)", url: "https://seranking.com/blog/llms-txt/", date: "updated October 2026" },
        { label: "Ahrefs: We tracked 1,885 pages adding schema", url: "https://ahrefs.com/blog/schema-ai-citations/", date: "May 2026" },
        { label: "Google Search Central: AI features and your website", url: "https://developers.google.com/search/docs/appearance/ai-features", date: "accessed December 2026" },
      ]}
      faq={FAQ}
    >
      <h2>What ChatGPT reads before it recommends anyone</h2>
      <p>
        When someone asks &ldquo;what&apos;s the best CRM for a small agency?&rdquo; with web search on, ChatGPT runs searches, reads a handful of pages and writes an
        answer from them. The brands in the answer are mostly the brands on those pages. Perplexity, Gemini, Claude and Google AI Overviews work the same way, with
        different search indexes behind them.
      </p>
      <p>Published studies agree on what those pages tend to be:</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Source type</th>
              <th>What the research found</th>
              <th>Study</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>&ldquo;Best X&rdquo; lists</td>
              <td>43.8% of the pages ChatGPT cited for software, product and agency recommendation prompts. 79.1% of the lists it used had been updated in 2025.</td>
              <td>Ahrefs, Dec 2025, 750 prompts</td>
            </tr>
            <tr>
              <td>Web mentions</td>
              <td>Branded web mentions correlated about 0.66 to 0.71 with AI visibility across ChatGPT, AI Mode and AI Overviews. Backlinks were &ldquo;very weak&rdquo;.</td>
              <td>Ahrefs, Dec 2025, 75,000 brands</td>
            </tr>
            <tr>
              <td>YouTube</td>
              <td>YouTube mentions had the strongest correlation of any factor, about 0.74.</td>
              <td>Ahrefs, Dec 2025</td>
            </tr>
            <tr>
              <td>Reddit</td>
              <td>Reddit was the first or second most-cited domain on every engine tested (ChatGPT, Gemini, Perplexity, AI Mode, AI Overviews).</td>
              <td>Peec AI, Mar 2026, 30M sources</td>
            </tr>
            <tr>
              <td>Review sites</td>
              <td>G2 was in Perplexity&apos;s top five cited domains, and in the overall top ten.</td>
              <td>Peec AI, Mar 2026</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Correlation is not causation, and the Ahrefs authors say so. But the pattern is consistent: AI recommends the brands that other sites already talk about.
      </p>

      <h2>Why the answer changes between engines and between runs</h2>
      <p>
        If you asked ChatGPT once and saw your competitor, that tells you less than it seems. SparkToro and Gumshoe ran 12 prompts through ChatGPT, Claude and Google&apos;s AI
        2,961 times (January 2026). ChatGPT and Google&apos;s AI gave the same list of brands less than 1 time in 100, and the same list in the same order about 1 time in
        1,000. Rand Fishkin&apos;s conclusion: measure how often a brand appears across many runs, not its position in one answer.
      </p>
      <p>Engines also read different parts of the web:</p>
      <ul>
        <li>
          <b>ChatGPT</b>: Seer Interactive found more than 87% of ChatGPT search citations matched Bing&apos;s top 20 results for the same question (February 2025, about 100
          queries). Wikipedia was ChatGPT&apos;s top cited domain in both Peec AI&apos;s and Profound&apos;s data.
        </li>
        <li>
          <b>Perplexity</b>: Reddit leads by a wide margin. In Profound&apos;s data it was 46.7% of Perplexity&apos;s top-10 domain citations.
        </li>
        <li>
          <b>Google AI Overviews and AI Mode</b>: YouTube and Reddit lead, per Peec AI, and Ahrefs found AI Overviews weight domain authority more than other assistants.
        </li>
        <li>
          <b>Claude</b>: TechCrunch reported in March 2025 that Claude&apos;s web search appears to use Brave Search, a different index again.
        </li>
      </ul>
      <p>
        So &ldquo;ChatGPT recommends them&rdquo; and &ldquo;Perplexity recommends us&rdquo; can both be true on the same day.
      </p>

      <h2>The main reasons a competitor wins, and what to check</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Reason</th>
              <th>What to check</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>They are on the &ldquo;best X&rdquo; lists and you are not</td>
              <td>Search Google and Bing for &ldquo;best [your category]&rdquo; and &ldquo;[competitor] alternatives&rdquo;. Count how many of the top 10 lists name them and how many name you.</td>
            </tr>
            <tr>
              <td>They have more reviews on the sites AI cites</td>
              <td>Compare review counts and recency on G2, Capterra, Trustpilot or the review site that matters in your category.</td>
            </tr>
            <tr>
              <td>They come up in community threads</td>
              <td>Search Reddit for your category and problem. Note which threads rank in Google and who gets recommended in them.</td>
            </tr>
            <tr>
              <td>They are on YouTube</td>
              <td>Search YouTube for &ldquo;[category] review&rdquo; and &ldquo;[competitor] vs&rdquo;. Count third-party videos that mention each brand.</td>
            </tr>
            <tr>
              <td>Their site answers the buyer&apos;s question directly</td>
              <td>Do they have category, comparison and pricing pages written for the exact question? Do you?</td>
            </tr>
            <tr>
              <td>AI crawlers cannot read your site</td>
              <td>
                Check robots.txt for blocks on AI search crawlers such as OAI-SearchBot (ChatGPT) and PerplexityBot. OpenAI says sites that block OAI-SearchBot are not shown in ChatGPT search answers.
                Load your key pages with JavaScript off: Vercel found the major AI crawlers do not render JavaScript (Gemini, via Googlebot, is the exception).
              </td>
            </tr>
            <tr>
              <td>You are missing or weak in Bing</td>
              <td>Search Bing for your top buyer questions. Given the Seer finding above, a page that does not rank in Bing is unlikely to be cited by ChatGPT.</td>
            </tr>
            <tr>
              <td>AI has stale or wrong facts about you</td>
              <td>Ask each engine what you cost and who you are for. If a cited page lists old prices, a retired product or the wrong category, answers can repeat it. Ask the page owner to correct it.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>What to do first, ranked by the evidence</h2>
      <ol>
        <li>
          <b>Get onto the lists and review sites that are already cited.</b> Find the specific pages behind your competitor&apos;s recommendations and pitch the authors with
          something useful: a correction, a free account, data. This targets the single largest source type in the Ahrefs data.
        </li>
        <li>
          <b>Earn third-party YouTube coverage.</b> Reviews, comparisons and tutorials by other people. It is the strongest correlation in the 75,000-brand study.
        </li>
        <li>
          <b>Remove technical blockers.</b> Allow AI search crawlers, serve your main content in the HTML, and make sure your key pages are indexed in Bing and Google.
          These are cheap and only need doing once.
        </li>
        <li>
          <b>Publish pages that answer the buyer&apos;s exact question.</b> Comparison, alternatives and pricing pages with clear facts. Ahrefs&apos; July 2026 experiment
          found self-published pages helped a new brand in a narrow category, but for an established brand 94% of new mentions came from third-party content, and many
          citations were temporary.
        </li>
        <li>
          <b>Take part honestly in the threads AI cites.</b> Reddit weight varies by engine, so start with the threads that actually appear in your answers.
        </li>
      </ol>
      <p>
        Our <Link href="/methodology">methodology page</Link> lists the same order and the sources behind it.
      </p>

      <h2>What doesn&apos;t move the needle</h2>
      <ul>
        <li>
          <b>llms.txt.</b> SE Ranking checked about 300,000 domains and found no correlation between having the file and being cited by AI (study updated October 2026).
        </li>
        <li>
          <b>Schema markup.</b> Ahrefs tracked 1,885 pages that added JSON-LD against matched controls: &ldquo;no major uplift in citations on any platform&rdquo; (May 2026).
        </li>
        <li>
          <b>AI-specific rewrites.</b> Google says you don&apos;t need new machine-readable files, AI text files or special markup to appear in its AI features, and that
          optimizing for them &ldquo;is still SEO&rdquo;.
        </li>
      </ul>
      <p>
        Both files are reasonable hygiene. Neither explains why a competitor is recommended. The full evidence is in{" "}
        <Link href="/research/llms-txt-schema-evidence">Does llms.txt work? What the evidence says</Link>.
      </p>

      <h2>How to find exactly which pages are behind it</h2>
      <p>You can do this by hand:</p>
      <ol>
        <li>Write 10 to 20 questions your buyers ask before they know your name: &ldquo;best X for Y&rdquo;, &ldquo;alternatives to Z&rdquo;, &ldquo;how do I fix P&rdquo;.</li>
        <li>Ask each one in ChatGPT, Perplexity and Gemini with web search on, at least three times each, in a logged-out or private window.</li>
        <li>Record which brands appear and copy every cited link into a spreadsheet.</li>
        <li>Sort the links by how often they appear. The top 10 pages are your outreach list.</li>
      </ol>
      <p>
        Or let us do it. The <Link href="/#check">free check</Link> asks 5 of your buyer questions on ChatGPT and Perplexity in about 60 seconds and shows who is recommended
        instead of you. Paid reports ask 30 to 50 questions across 5 or 6 engines, several times each, and list every cited page with a ranked fix plan. See a{" "}
        <Link href="/sample">sample report</Link>, the <Link href="/pricing">pricing</Link>, or our guide to{" "}
        <Link href="/guides/check-if-chatgpt-recommends-your-brand">checking whether ChatGPT recommends your brand</Link>.
      </p>
    </Article>
  );
}
