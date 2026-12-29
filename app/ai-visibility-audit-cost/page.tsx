import { Price } from "@/components/SlotPrice";
import Link from "next/link";
import { Article } from "@/components/Article";
import { pageMeta } from "@/lib/seo";

const PATH = "/ai-visibility-audit-cost";
const TITLE = "What does an AI visibility (GEO) audit cost in 2026?";
const DESCRIPTION =
  "GEO and AI visibility audits cost $99 to $15,000 one-time, depending on who does the work. Price bands, what each level includes, and how to judge any audit.";

export const metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: PATH });

const FAQ: [string, string][] = [
  [
    "Is a $5,000 GEO audit better than a $99 one?",
    "Not automatically. Most of the price difference pays for human time: someone reading the answers, interviewing your team and helping with fixes. A cheap audit that asks 50 unbranded questions several times and shows every raw answer can tell you more than an expensive one built on a dozen branded prompts. Judge the method, not the price.",
  ],
  [
    "How often should I re-run an AI visibility audit?",
    "Re-run it after you have shipped a batch of fixes and given the engines time to pick up the changes, or every few months if nothing has changed. If you need weekly numbers for many prompts, markets or clients, a monitoring subscription is the better fit.",
  ],
  [
    "Can any audit guarantee that ChatGPT will recommend my brand?",
    "No. Nobody controls what ChatGPT, Gemini, Perplexity, Claude or Google AI Overviews recommend, and answers change between runs. A good audit shows where you stand, which pages the engines rely on, and which fixes have the strongest published evidence behind them.",
  ],
  [
    "Why do AI visibility tools charge monthly while audits are one-time?",
    "Monitoring tools re-ask a fixed set of prompts on a schedule, often daily, so you pay for ongoing collection and trend charts. An audit is a single, deeper look at one point in time, usually with a fix plan, so it is priced once.",
  ],
  [
    "What does WhyThem's audit cost?",
    "The free check is $0. Snapshot, Pro Report and done-for-you use early-buyer pricing: they start at $9, $49 and $199 and rise $30 after every 10 reports sold, up to $500 (current prices are on the pricing page). Snapshot and Pro reports have a 7-day money-back guarantee, and agencies can buy packs of 3, 10 or 25 reports.",
  ],
];

export default function AuditCost() {
  return (
    <Article
      path={PATH}
      eyebrow="Pricing guide"
      title={TITLE}
      description={DESCRIPTION}
      updated="2026-12-23"
      published="2026-12-23"
      lead={
        <p>
          A one-time AI visibility (GEO) audit costs from about $99 to $15,000, and the price mostly tracks who does the work: automated scans $99&ndash;$499, productised
          audits $440&ndash;$1,500, consultant audits $1,500&ndash;$5,000 and agency sprints $5,000&ndash;$15,000 (GTM 80/20, November 2026). Monitoring tools are a different
          purchase, billed monthly, for example Peec AI at $95&ndash;$495 a month. WhyThem&apos;s one-time reports cost <Price tier="snapshot" /> (Snapshot) or{" "}
          <Price tier="pro" /> (Pro Report) at today&apos;s early-buyer prices, with every raw AI answer included.
        </p>
      }
      sources={[
        { label: "GTM 80/20, How much does a GEO audit cost in 2026?", url: "https://www.gtm8020.com/blog/geo-audit-cost", date: "published October 2026, updated November 2026" },
        { label: "Peec AI pricing", url: "https://www.peec.ai/pricing", date: "checked December 2026" },
        { label: "Otterly.AI pricing", url: "https://webflow.otterly.ai/pricing", date: "checked December 2026" },
        { label: "HubSpot AI Search Grader", url: "https://www.hubspot.com/ai-search-grader", date: "checked December 2026" },
        { label: "Semrush, AI Visibility Toolkit (knowledge base)", url: "https://www.semrush.com/kb/1493-ai-visibility-toolkit", date: "checked December 2026" },
        {
          label: "SparkToro, AIs are highly inconsistent when recommending brands or products",
          url: "https://sparktoro.com/blog/new-research-ais-are-highly-inconsistent-when-recommending-brands-or-products-marketers-should-take-care-when-tracking-ai-visibility/",
          date: "January 2026",
        },
        { label: "Ahrefs, \u201cBest X\u201d lists research", url: "https://ahrefs.com/blog/best-lists-research/", date: "December 2025" },
        { label: "Google Search Central, AI features and your website", url: "https://developers.google.com/search/docs/appearance/ai-features", date: "checked December 2026" },
        { label: "WhyThem pricing", url: "https://www.whythem.dev/pricing", date: "December 2026" },
      ]}
      faq={FAQ}
      cta="check"
    >
      <h2>Price bands at a glance</h2>
      <p>
        These are one-time prices for a GEO or AI visibility audit, grouped by who does the work. The bands come from GTM 80/20&apos;s pricing guide (published October 28,
        2026, updated November 22, 2026), which collected published prices from audit sellers.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Type of audit</th>
              <th>Typical price</th>
              <th>What you usually get</th>
              <th>Source, date</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Automated scan</td>
              <td>$99&ndash;$499</td>
              <td>Software runs a set of prompts and produces a report</td>
              <td>GTM 80/20, Nov 2026</td>
            </tr>
            <tr>
              <td>Productised audit</td>
              <td>$440&ndash;$1,500</td>
              <td>Fixed prompt set, competitor check, fix list</td>
              <td>GTM 80/20, Nov 2026</td>
            </tr>
            <tr>
              <td>Consultant audit</td>
              <td>$1,500&ndash;$5,000</td>
              <td>A person reads the answers, maps cited pages, ranks fixes</td>
              <td>GTM 80/20, Nov 2026</td>
            </tr>
            <tr>
              <td>Agency audit sprint</td>
              <td>$5,000&ndash;$15,000</td>
              <td>A 4&ndash;6 week audit and roadmap</td>
              <td>GTM 80/20, Nov 2026</td>
            </tr>
            <tr>
              <td>Audit plus fixes programme</td>
              <td>$5,000&ndash;$50,000</td>
              <td>Audit, fixes shipped for you, re-measurement</td>
              <td>GTM 80/20, Nov 2026</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Monitoring tools sit outside these bands because they are subscriptions. They re-ask a fixed set of prompts on a schedule and chart the trend. Published prices
        checked on December 23, 2026:
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Monitoring tool</th>
              <th>Published price</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Otterly.AI</td>
              <td>&euro;29&ndash;&euro;489 a month (16 to 403 prompts); Enterprise custom</td>
              <td>Otterly.AI pricing page, Dec 2026</td>
            </tr>
            <tr>
              <td>HubSpot AEO</td>
              <td>$50 a month</td>
              <td>HubSpot AI Search Grader page, Dec 2026</td>
            </tr>
            <tr>
              <td>Peec AI</td>
              <td>$95, $245 or $495 a month (50, 150 or 350 prompts); Enterprise custom</td>
              <td>Peec AI pricing page, Dec 2026</td>
            </tr>
            <tr>
              <td>Semrush AI Visibility Toolkit</td>
              <td>$99 a month (25 tracked prompts, one domain)</td>
              <td>Semrush knowledge base, Dec 2026</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        For a side-by-side of what these tools include, see <Link href="/compare">AI visibility tools compared</Link>.
      </p>

      <h2>What you should get at each price</h2>
      <h3>Free to $99: a yes-or-no answer</h3>
      <p>
        Free checkers tell you whether you show up at all on a handful of questions. That is useful as a first look, not as a basis for a plan. Check what the tool
        actually measures: HubSpot&apos;s free AI Search Grader, for example, says it asks models how they describe your brand based on their training data, which is a
        different thing from the live, web-searched answers your buyers see.
      </p>
      <h3>$99 to $1,500: a structured report</h3>
      <p>
        At this level you should get a defined set of buyer questions, several engines, a list of competitors that appear instead of you, and a fix list. Productised
        audits in GTM 80/20&apos;s list include a fixed prompt set, a competitor check and fixes. Ask for the raw answers; without them you cannot check the numbers.
      </p>
      <h3>$1,500 to $15,000: human judgement and a roadmap</h3>
      <p>
        Consultant and agency audits add a person who reads the answers, interviews your team, maps the pages the engines cite and writes a roadmap. Agency sprints run
        four to six weeks. You are paying for time and for help turning findings into work. That is worth it if you lack the people to act on a report yourself.
      </p>

      <h2>How to judge any audit, whatever it costs</h2>
      <p>Ask these eight questions before you pay. They matter more than the price.</p>
      <ol>
        <li>
          <b>How many questions?</b> Five questions tell you if you exist. Thirty to fifty cover a category well enough to see patterns.
        </li>
        <li>
          <b>Are most questions unbranded?</b> &ldquo;Best payroll software for a 20-person agency&rdquo; is where buyers decide. Questions that name you (&ldquo;What is
          Acme?&rdquo;) flatter the result.
        </li>
        <li>
          <b>How many runs per engine?</b> SparkToro&apos;s January 2026 study of 2,961 runs found less than a 1 in 100 chance that ChatGPT or Google&apos;s AI gives the
          same list of brands twice. One run per question is not enough to rely on. Look for repeated runs and mention rates, not a single &ldquo;rank&rdquo;.
        </li>
        <li>
          <b>Which engines, and how were answers collected?</b> ChatGPT, Gemini, Perplexity, Claude and Google AI Overviews can all disagree. Ask whether answers came from
          the consumer apps or from APIs, and whether web search was on. API answers can differ from what a logged-in user sees.
        </li>
        <li>
          <b>Can you see every raw answer?</b> A score with no answers behind it cannot be checked or argued with.
        </li>
        <li>
          <b>Does it list the pages the engines cite?</b> Those pages are where most fixes happen. Ahrefs found that &ldquo;best X&rdquo; blog lists made up 43.8% of the
          pages ChatGPT cited across 750 recommendation-style prompts (December 2025).
        </li>
        <li>
          <b>Are fixes ranked by evidence?</b> Be wary of audits that lead with llms.txt files or schema markup. Google says you do not need new machine-readable files,
          AI text files or special schema to appear in its AI features. Our review of the published evidence is in{" "}
          <Link href="/research/llms-txt-schema-evidence">llms.txt and schema: what the evidence says</Link>.
        </li>
        <li>
          <b>Does anyone promise results?</b> No one can guarantee an AI recommendation. Treat a guarantee as a warning sign.
        </li>
      </ol>

      <h2>One-time audit or monitoring?</h2>
      <p>A one-time audit is usually enough when:</p>
      <ul>
        <li>You want a baseline and a fix plan, then plan to re-check in a few months.</li>
        <li>You are a small team that will act on a short list of fixes, not watch a dashboard.</li>
        <li>You are deciding whether AI search matters for your category at all.</li>
      </ul>
      <p>A monitoring subscription is the better fit when:</p>
      <ul>
        <li>You need weekly or daily trend numbers for leadership or clients.</li>
        <li>You track many prompts, several countries or languages, or several brands.</li>
        <li>You already ship AI visibility work continuously and need to see each change land.</li>
      </ul>
      <p>
        Do the maths for your case. Peec AI&apos;s Starter plan at $95 a month is $1,140 over a year on monthly billing (it lists a 15% discount for annual billing).
        Otterly.AI&apos;s Lite plan is &euro;29 a month for 16 prompts. If you will look at the numbers once a quarter, a one-time report each quarter may cost less; if
        you look every week, a subscription is better value.
      </p>

      <h2>The free DIY option</h2>
      <p>
        You can run a rough audit yourself in an afternoon. Write ten unbranded questions your buyers ask, ask each one three times in ChatGPT and Perplexity with web
        search on, and log every brand named and every page cited in a spreadsheet. Our step-by-step guide is{" "}
        <Link href="/guides/check-if-chatgpt-recommends-your-brand">how to check if ChatGPT recommends your brand</Link>. The limits are time and consistency: repeating
        this across five engines and 50 questions is several hundred answers to read.
      </p>

      <h2>Where WhyThem sits</h2>
      <p>
        WhyThem is an automated, one-time report priced at or below the bottom of the automated band. All prices are one-time, with a 7-day money-back guarantee. Questions
        are asked in English from a US location.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Option</th>
              <th>Price</th>
              <th>What you get</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Free check</td>
              <td>$0</td>
              <td>5 questions, ChatGPT and Perplexity, once each</td>
            </tr>
            <tr>
              <td>Snapshot</td>
              <td>
                <Price tier="snapshot" />
              </td>
              <td>30 questions, 5 engines; ChatGPT and Gemini asked twice, the others once</td>
            </tr>
            <tr>
              <td>Pro Report</td>
              <td>
                <Price tier="pro" /> (early-buyer price, +$30 every 10 reports sold)
              </td>
              <td>
                50 questions; ChatGPT, Gemini and Perplexity 3 times each, Claude and AI Overviews once, live web answers on the top 10. Adds an outreach list, fact-check,
                fix kit and one free re-run.
              </td>
            </tr>
            <tr>
              <td>Done-for-you</td>
              <td>
                <Price tier="dfy" />
              </td>
              <td>The Pro Report plus a written comparison page and FAQ page and pitches to the editors of the top 5 pages AI cites, delivered within 7 days</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Every paid report shows the raw answers behind each number, the pages each engine cites and fixes ranked by the strength of published evidence. What it does not
        do: it does not track you week by week (the Pro Report includes one re-run), and it does not cover Microsoft Copilot, Meta AI, Grok or DeepSeek. See the{" "}
        <Link href="/sample">sample report</Link>, the <Link href="/methodology">methodology</Link> or <Link href="/pricing">pricing</Link>, or start with the{" "}
        <Link href="/#check">free check</Link>.
      </p>
    </Article>
  );
}
