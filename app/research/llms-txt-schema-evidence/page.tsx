import Link from "next/link";
import { Article } from "@/components/Article";
import { pageMeta } from "@/lib/seo";

const PATH = "/research/llms-txt-schema-evidence";
const TITLE = "Does llms.txt work? What the evidence says (December 2026)";
const DESCRIPTION =
  "No published study shows llms.txt or schema make AI assistants cite or recommend a site more. The studies, sample sizes and dates, and what correlates instead.";

export const metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: PATH });

const FAQ: [string, string][] = [
  [
    "Does Google use llms.txt?",
    "Google says its search does not use AI text files. Its AI features documentation says you don't need to create new machine-readable files, AI text files, markup or Markdown to appear in Google Search, and that creating them for other services will neither harm nor help your visibility in Google Search.",
  ],
  [
    "Does schema markup help you show up in ChatGPT or AI Overviews?",
    "Not in the best test so far. Ahrefs compared 1,885 pages that added JSON-LD with matched pages that did not (May 2026) and found no major citation uplift on ChatGPT, AI Mode or AI Overviews. Google says no special schema is needed for its AI features, though structured data still helps with rich results in normal search.",
  ],
  [
    "Should I remove llms.txt or schema from my site?",
    "No. Neither has been shown to hurt AI visibility, schema still matters for rich results in Google, and llms.txt can be a useful summary for AI agents and developer tools. Just don't count on either one to change what AI assistants recommend.",
  ],
  [
    "Why do some AI-cited pages have more schema?",
    "Ahrefs found AI-cited pages were almost three times more likely to have JSON-LD than pages that were not cited. As Ahrefs notes, that correlation does not show that schema causes citations. When Ahrefs tracked pages before and after adding it, citations barely moved.",
  ],
  [
    "What should I work on instead?",
    "The signals that correlate with AI visibility in large studies: mentions of your brand across the web, third-party YouTube coverage, a place on the \u201cbest X\u201d lists AI cites, and honest presence in the community threads it quotes. Fix crawl blockers first, because they are cheap and binary.",
  ],
];

export default function LlmsTxtSchemaEvidence() {
  return (
    <Article
      path={PATH}
      eyebrow="Research"
      title={TITLE}
      description={DESCRIPTION}
      updated="2026-12-23"
      published="2026-12-23"
      lead={
        <p>
          No published study shows that llms.txt makes AI assistants cite or recommend a site more. SE Ranking found no correlation between llms.txt and AI citations across
          about 300,000 domains (study updated October 2026), Google says no AI text files or special markup are needed for its AI features, and Ahrefs&apos; May 2026 test of 1,885 pages
          found no measurable citation lift from adding schema. Both are cheap hygiene, not a visibility strategy.
        </p>
      }
      sources={[
        { label: "SE Ranking: LLMs.txt study (~300,000 domains)", url: "https://seranking.com/blog/llms-txt/", date: "updated October 2026" },
        {
          label: "Search Engine Journal: LLMs.txt shows no clear effect on AI citations, based on 300k domains",
          url: "https://www.searchenginejournal.com/llms-txt-shows-no-clear-effect-on-ai-citations-based-on-300k-domains/",
          date: "November 2025",
        },
        { label: "Ahrefs: We tracked 1,885 pages adding schema. AI citations barely moved", url: "https://ahrefs.com/blog/schema-ai-citations/", date: "May 2026" },
        { label: "Google Search Central: AI features and your website", url: "https://developers.google.com/search/docs/appearance/ai-features", date: "accessed December 2026" },
        { label: "Seer Interactive: Do AI models reward structured data? (case study)", url: "https://www.seerinteractive.com/work/case-studies/do-ai-models-reward-structured-data-testing-schema-in-geo", date: "undated, accessed December 2026" },
        { label: "llmstxt.org: The /llms.txt file (proposal by Jeremy Howard)", url: "https://llmstxt.org/", date: "September 2024" },
        { label: "Ahrefs: Top brand visibility factors in ChatGPT, AI Mode and AI Overviews (75k brands)", url: "https://ahrefs.com/blog/ai-brand-visibility-correlations", date: "December 2025" },
        { label: "Ahrefs: “Best X” lists research (750 prompts, ChatGPT)", url: "https://ahrefs.com/blog/best-lists-research/", date: "December 2025" },
        { label: "Peec AI: Top domains cited by AI search (30M sources)", url: "https://peec.ai/blog/top-domains-cited-by-ai-search-analysis-based-on-30m-sources", date: "March 2026" },
        { label: "WhyThem llms.txt", url: "https://www.whythem.dev/llms.txt", date: "December 2026" },
      ]}
      faq={FAQ}
    >
      <h2>What llms.txt is</h2>
      <p>
        llms.txt is a proposed convention, published by Jeremy Howard in September 2024: a Markdown file at <code>/llms.txt</code> with a site name, a short summary and
        lists of links to the pages that matter. The proposal says it is meant to be read &ldquo;on demand, when an agent needs information about a topic while assisting a
        user&rdquo;. It was designed as a reading aid for agents, not as a ranking signal.
      </p>

      <h2>The evidence so far</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Claim tested</th>
              <th>Study</th>
              <th>Sample</th>
              <th>Date</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>llms.txt increases AI citations</td>
              <td>
                <a href="https://seranking.com/blog/llms-txt/" target="_blank" rel="noreferrer">
                  SE Ranking
                </a>
              </td>
              <td>~300,000 domains</td>
              <td>Nov 2025, updated Oct 2026</td>
              <td>No correlation. Removing llms.txt from their prediction model made it more accurate. About 10% of domains had the file.</td>
            </tr>
            <tr>
              <td>Adding schema increases AI citations</td>
              <td>
                <a href="https://ahrefs.com/blog/schema-ai-citations/" target="_blank" rel="noreferrer">
                  Ahrefs
                </a>
              </td>
              <td>1,885 pages vs matched controls</td>
              <td>May 2026</td>
              <td>ChatGPT +2.2% and AI Mode +2.4%, both indistinguishable from zero. AI Overviews &minus;4.6%. &ldquo;No major uplift in citations on any platform.&rdquo;</td>
            </tr>
            <tr>
              <td>Google needs AI files or special markup</td>
              <td>
                <a href="https://developers.google.com/search/docs/appearance/ai-features" target="_blank" rel="noreferrer">
                  Google Search Central
                </a>
              </td>
              <td>Official documentation</td>
              <td>Accessed Dec 2026</td>
              <td>&ldquo;You don&apos;t need to create new machine readable files, AI text files, markup, or Markdown to appear in Google Search.&rdquo; No special schema is required.</td>
            </tr>
            <tr>
              <td>Schema increases AI crawler visits</td>
              <td>
                <a href="https://www.seerinteractive.com/work/case-studies/do-ai-models-reward-structured-data-testing-schema-in-geo" target="_blank" rel="noreferrer">
                  Seer Interactive
                </a>
              </td>
              <td>One travel site, page count not stated</td>
              <td>Undated</td>
              <td>12% more OpenAI bot hits on pages with expanded offer schema, against a 3% drop on control pages. This measured crawling, not citations or recommendations.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Two limits are worth stating. SE Ranking&apos;s study is correlational, and the authors note that results can change as variables are added or removed. Ahrefs&apos;
        schema test only covered pages that AI Overviews already cited heavily, so it says little about brand-new pages that AI has never seen. Neither study proves the
        files can never help. Together they show there is no measured benefit to point to today.
      </p>

      <h2>What does correlate with AI visibility</h2>
      <p>The same research groups have found much stronger signals elsewhere:</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Signal</th>
              <th>Finding</th>
              <th>Study</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>YouTube mentions</td>
              <td>Strongest correlation with AI visibility of any factor tested, about 0.74</td>
              <td>Ahrefs, Dec 2025, 75,000 brands</td>
            </tr>
            <tr>
              <td>Branded web mentions</td>
              <td>About 0.66 to 0.71 across ChatGPT, AI Mode and AI Overviews. Backlinks were &ldquo;very weak&rdquo;.</td>
              <td>Ahrefs, Dec 2025</td>
            </tr>
            <tr>
              <td>&ldquo;Best X&rdquo; lists</td>
              <td>43.8% of the pages ChatGPT cited for recommendation prompts</td>
              <td>Ahrefs, Dec 2025, 750 prompts</td>
            </tr>
            <tr>
              <td>Reddit</td>
              <td>First or second most-cited domain on every engine tested</td>
              <td>Peec AI, Mar 2026, 30M sources</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        These are correlations too, but they are large and they agree with each other: AI assistants recommend the brands that other sites talk about. If you are
        deciding where to spend a week, spend it there. Our guide on{" "}
        <Link href="/why-ai-recommends-your-competitor">why ChatGPT recommends your competitor</Link> turns this into a checklist.
      </p>

      <h2>Why people still add llms.txt and schema</h2>
      <ul>
        <li>
          <b>They are cheap.</b> An llms.txt file takes an hour. Structured data is often a template change.
        </li>
        <li>
          <b>Schema has a real non-AI use.</b> Google still recommends structured data because it can make pages eligible for rich results in normal search.
        </li>
        <li>
          <b>llms.txt is useful documentation.</b> A short, current summary of what you sell, your prices and your key pages is handy for coding agents, AI browser tools
          and anyone pasting your site into a chat. That is the use the proposal was written for.
        </li>
        <li>
          <b>It costs nothing to be ready.</b> SE Ranking describes the file as low-effort preparation in case AI systems start using it, while saying it is optional for
          now.
        </li>
      </ul>
      <p>
        The problem is not adding them. The problem is being sold them as the fix. If an agency or tool tells you llms.txt or schema will get you recommended by ChatGPT,
        ask for the study.
      </p>

      <h2>What WhyThem does on its own site</h2>
      <p>
        We publish an <a href="https://www.whythem.dev/llms.txt">llms.txt file</a> and structured data (organization, prices, articles, FAQs and breadcrumbs) because they
        are cheap and keep our facts in one consistent, machine-readable place. We label both as hygiene. Our reports rank them last in the fix plan, after earned
        coverage, YouTube, crawl blockers and buyer-question pages, and say plainly that neither has a proven effect on today&apos;s engines. The order and the sources are on
        our <Link href="/methodology">methodology page</Link>.
      </p>
      <p>
        If you want to see what actually drives your category&apos;s answers, the <Link href="/#check">free check</Link> asks 5 buyer questions on ChatGPT and Perplexity and
        shows who gets recommended and which page is cited. The <Link href="/sample">sample report</Link> shows the full version.
      </p>
    </Article>
  );
}
