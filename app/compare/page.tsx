import { Price } from "@/components/SlotPrice";
import Link from "next/link";
import { Article } from "@/components/Article";
import { pageMeta } from "@/lib/seo";

const PATH = "/compare";
const TITLE = "AI visibility tools compared: Profound, Peec AI, Otterly";
const DESCRIPTION =
  "WhyThem, Profound, Peec AI, Otterly.AI, HubSpot, Semrush and Ahrefs compared as of December 2026: pricing model, engines, raw answers, fixes and free tools.";

export const metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: PATH });

const SRC = {
  profound: "https://www.tryprofound.com/pricing",
  profoundHome: "https://www.tryprofound.com/",
  profoundFree: "https://www.tryprofound.com/blog/free-aeo-report-check-ai-visibility",
  peec: "https://www.peec.ai/pricing",
  peecHome: "https://www.peec.ai/",
  otterly: "https://webflow.otterly.ai/pricing",
  otterlyHelp: "https://help.otterly.ai/pricing-of-otterlyai",
  hubspot: "https://www.hubspot.com/ai-search-grader",
  semrush: "https://www.semrush.com/kb/1493-ai-visibility-toolkit",
  semrushFree: "https://www.semrush.com/free-tools/ai-search-visibility-checker/",
  ahrefs: "https://ahrefs.com/pricing",
  ahrefsFree: "https://ahrefs.com/free-ai-visibility",
};

const FAQ: [string, string][] = [
  [
    "What is a good Profound alternative?",
    "It depends on why you are switching. Profound's pricing page says it retired its Starter and Growth plans for brands in September 2026 and now lists Enterprise only. If you want self-serve monitoring at a published price, Peec AI (from $95 a month) and Otterly.AI (from €29 a month) list theirs. If you want a one-time look rather than a subscription, WhyThem or a free checker may be enough.",
  ],
  [
    "Is WhyThem a monitoring tool?",
    "No. WhyThem is a one-time report. The Pro Report includes one free re-run between day 7 and day 60 so you can see what changed, but there is no daily or weekly tracking. If you need trend lines, use a monitoring tool.",
  ],
  [
    "Why do different tools give my brand different scores?",
    "They ask different questions, on different engines, a different number of times, and collect answers in different ways (consumer app, API, or the model's training data). AI answers also vary between runs: SparkToro found less than a 1 in 100 chance that ChatGPT or Google's AI returns the same list of brands twice. Compare tools on method, not on the headline score.",
  ],
  [
    "Which of these tools cover Claude?",
    "As listed on their own pages in December 2026: Profound includes Claude among its 11 engines; Peec AI offers Claude models on its Enterprise plan; Otterly.AI charges 3 credits per Claude check; Ahrefs shows Claude among the platforms for its custom prompt packages; WhyThem asks Claude once per question on paid reports. Semrush's knowledge base names ChatGPT and Google AI Mode for its toolkit.",
  ],
  [
    "Can I use a one-time report and a monitoring tool together?",
    "Yes, and it is a sensible order. Use a one-time report to find the buyer questions where you are missing and the pages the engines cite, then load those questions into a monitoring tool to watch whether your fixes land.",
  ],
];

export default function Compare() {
  return (
    <Article
      path={PATH}
      eyebrow="Compare"
      title={TITLE}
      description={DESCRIPTION}
      updated="2026-12-23"
      published="2026-12-23"
      lead={
        <p>
          Profound, Peec AI and Otterly.AI are monitoring subscriptions: they re-ask a set of prompts on a schedule and chart how often you appear over time. WhyThem is a
          one-time report (Snapshot <Price tier="snapshot" />, Pro Report <Price tier="pro" /> at today&apos;s early-buyer prices) with every raw AI answer and a ranked fix plan, but no ongoing tracking. Choose
          a monitoring tool if you need weekly trends across many prompts, markets or clients; choose a one-time report if you want a baseline and a plan to act on.
        </p>
      }
      sources={[
        { label: "Profound pricing", url: SRC.profound, date: "checked December 2026" },
        { label: "Profound home page", url: SRC.profoundHome, date: "checked December 2026" },
        { label: "Profound, free AEO report", url: SRC.profoundFree, date: "January 2026" },
        { label: "Peec AI pricing", url: SRC.peec, date: "checked December 2026" },
        { label: "Peec AI home page", url: SRC.peecHome, date: "checked December 2026" },
        { label: "Otterly.AI pricing", url: SRC.otterly, date: "checked December 2026" },
        { label: "Otterly.AI help centre, pricing and credits", url: SRC.otterlyHelp, date: "updated December 2026" },
        { label: "HubSpot AI Search Grader", url: SRC.hubspot, date: "checked December 2026" },
        { label: "Semrush, AI Visibility Toolkit (knowledge base)", url: SRC.semrush, date: "checked December 2026" },
        { label: "Semrush, free AI Search Visibility Checker", url: SRC.semrushFree, date: "checked December 2026" },
        { label: "Ahrefs pricing (Brand Radar AI)", url: SRC.ahrefs, date: "checked December 2026" },
        { label: "Ahrefs, free AI visibility checker", url: SRC.ahrefsFree, date: "checked December 2026" },
        {
          label: "SparkToro, AIs are highly inconsistent when recommending brands or products",
          url: "https://sparktoro.com/blog/new-research-ais-are-highly-inconsistent-when-recommending-brands-or-products-marketers-should-take-care-when-tracking-ai-visibility/",
          date: "January 2026",
        },
        { label: "WhyThem pricing", url: "https://www.whythem.dev/pricing", date: "December 2026" },
        { label: "WhyThem methodology", url: "https://www.whythem.dev/methodology", date: "December 2026" },
      ]}
      faq={FAQ}
      cta="check"
    >
      <h2>The short version</h2>
      <p>
        These tools answer two different questions. Monitoring tools answer &ldquo;how is our AI visibility changing week to week?&rdquo; A one-time report answers
        &ldquo;where do we stand today, who gets recommended instead of us, and what should we fix first?&rdquo; Most teams need the second question answered before the
        first one is worth paying for every month, but large teams that already work on AI search every week are better served by monitoring.
      </p>

      <h2>Comparison table (as of December 23, 2026)</h2>
      <p>
        Every cell comes from the vendor&apos;s own pricing or product page, opened on December 23, 2026 (links below the table). &ldquo;Not listed&rdquo; means the page we
        checked did not say, not that the feature is missing. Prices change; check the vendor&apos;s page before you buy.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Tool</th>
              <th>Pricing model</th>
              <th>Starting price</th>
              <th>Engines listed</th>
              <th>Raw answers visible</th>
              <th>Fix plan or drafts</th>
              <th>Free tier or tool</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>WhyThem</td>
              <td>One-time report</td>
              <td>
                <Price tier="snapshot" /> (Snapshot); Pro <Price tier="pro" />; early-buyer prices rise $30 every 10 reports sold
              </td>
              <td>ChatGPT, Gemini, Perplexity, Claude, Google AI Overviews</td>
              <td>Yes, every answer</td>
              <td>Fix plan ranked by evidence; drafts (FAQ, comparison page, pitch emails) on Pro</td>
              <td>Free check: 5 questions on ChatGPT and Perplexity</td>
            </tr>
            <tr>
              <td>Profound</td>
              <td>Enterprise subscription (Starter and Growth retired for brands, Sept 2026)</td>
              <td>Custom; not listed</td>
              <td>Up to 11, including ChatGPT, Perplexity, Gemini, Claude, Google AI Overviews and AI Mode, Grok, DeepSeek</td>
              <td>Not listed</td>
              <td>AI Marketer agents that create and optimise content</td>
              <td>Free AEO report, described as &ldquo;a small sample&rdquo;</td>
            </tr>
            <tr>
              <td>Peec AI</td>
              <td>Monthly subscription; 15% off annual</td>
              <td>$95/month (50 prompts, 3 models, 1 country)</td>
              <td>Choose 3 of 10 on self-serve plans (incl. ChatGPT, Perplexity, Gemini, AI Overview, AI Mode); Claude on Enterprise</td>
              <td>Not listed</td>
              <td>Ranked plan rated by impact; suggested edits for existing pages</td>
              <td>Free trial; no free tier listed</td>
            </tr>
            <tr>
              <td>Otterly.AI</td>
              <td>Monthly subscription; 15% off annual</td>
              <td>&euro;29/month (16 prompts, 4 of 11 engines)</td>
              <td>4 of 11 on Lite, Standard and Premium; Enterprise unlimited</td>
              <td>Not listed</td>
              <td>GEO audit (crawlability and content checks) on every plan</td>
              <td>Free trial, no card required</td>
            </tr>
            <tr>
              <td>HubSpot AI Search Grader</td>
              <td>Free grader; HubSpot AEO monitoring is paid</td>
              <td>Free; HubSpot AEO $50/month</td>
              <td>GPT-5.4 mini, Perplexity, Gemini (based on training data)</td>
              <td>Not listed</td>
              <td>Score out of 100 on 5 dimensions with a written interpretation</td>
              <td>Free, form required for full results</td>
            </tr>
            <tr>
              <td>Semrush AI Visibility Toolkit</td>
              <td>Monthly subscription</td>
              <td>$99/month (25 tracked prompts, 1 domain); no free trial</td>
              <td>ChatGPT and Google AI Mode</td>
              <td>Not listed</td>
              <td>Not listed</td>
              <td>Free AI Search Visibility Checker (3 uses a day, no sign-up)</td>
            </tr>
            <tr>
              <td>Ahrefs Brand Radar AI</td>
              <td>Monthly subscription; custom prompt add-ons</td>
              <td>From $199/month; custom prompts from $50/month</td>
              <td>Custom prompts: Google, ChatGPT, Gemini, Perplexity, Claude</td>
              <td>Not listed</td>
              <td>Not listed</td>
              <td>Free AI visibility checker (no sign-up, top-5 preview)</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm">
        Sources by vendor: WhyThem <Link href="/pricing">pricing</Link> and <Link href="/methodology">methodology</Link>; Profound{" "}
        <a href={SRC.profound} target="_blank" rel="noreferrer">pricing</a>, <a href={SRC.profoundHome} target="_blank" rel="noreferrer">home page</a> and{" "}
        <a href={SRC.profoundFree} target="_blank" rel="noreferrer">free AEO report</a>; Peec AI <a href={SRC.peec} target="_blank" rel="noreferrer">pricing</a> and{" "}
        <a href={SRC.peecHome} target="_blank" rel="noreferrer">home page</a>; Otterly.AI <a href={SRC.otterly} target="_blank" rel="noreferrer">pricing</a> and{" "}
        <a href={SRC.otterlyHelp} target="_blank" rel="noreferrer">help centre</a>; HubSpot <a href={SRC.hubspot} target="_blank" rel="noreferrer">AI Search Grader</a>;
        Semrush <a href={SRC.semrush} target="_blank" rel="noreferrer">knowledge base</a> and{" "}
        <a href={SRC.semrushFree} target="_blank" rel="noreferrer">free checker</a>; Ahrefs <a href={SRC.ahrefs} target="_blank" rel="noreferrer">pricing</a> and{" "}
        <a href={SRC.ahrefsFree} target="_blank" rel="noreferrer">free checker</a>.
      </p>

      <h2>Which one fits you</h2>
      <h3>Choose Profound if&hellip;</h3>
      <p>
        You are an enterprise marketing team that needs wide engine coverage (up to 11 engines, including Grok and DeepSeek), prompt volume data, security features such as
        SSO and SOC 2, and AI agents that draft and optimise content. Its pricing page lists Enterprise only, so expect a sales process and a custom contract.
      </p>
      <h3>Choose Peec AI if&hellip;</h3>
      <p>
        You want self-serve daily tracking at a published price, from $95 a month for 50 prompts, with an action plan rated by impact. Self-serve plans let you pick 3 of
        10 models; Claude is listed on the Enterprise plan. A good fit for in-house teams and agencies who will check the numbers every week.
      </p>
      <h3>Choose Otterly.AI if&hellip;</h3>
      <p>
        You want the lowest published entry price for ongoing monitoring (&euro;29 a month for 16 prompts) and a crawlability and content check included on every plan.
        The free trial does not need a card, so it is easy to try before you commit.
      </p>
      <h3>Choose HubSpot, Semrush or Ahrefs if&hellip;</h3>
      <p>
        You already pay for one of them or want a quick free read. HubSpot&apos;s grader is free and scores how models describe your brand from training data. Semrush and
        Ahrefs both offer free checkers without sign-up and paid AI tracking that sits next to the SEO data you already use.
      </p>
      <h3>Choose WhyThem if&hellip;</h3>
      <p>
        You want a one-time look at live answers to the unbranded questions your buyers ask, across five engines, with every raw answer, the pages each engine cites and a
        ranked fix plan, without a subscription. The Pro Report adds drafts of the pages and pitches the plan recommends. See the <Link href="/sample">sample report</Link>{" "}
        to judge the output.
      </p>
      <p>
        WhyThem is not the right choice if you need weekly trend lines, many brands or clients tracked continuously, answers in languages other than English or from outside
        the US, or Microsoft Copilot, Meta AI, Grok or DeepSeek. A monitoring tool will serve you better there.
      </p>

      <h2>Questions to ask any tool before you buy</h2>
      <ul>
        <li>Can I see the full text of every AI answer behind each number?</li>
        <li>Are answers collected from the consumer apps, from APIs, or from the model&apos;s training data, and is web search on?</li>
        <li>How many times is each prompt asked per engine, and is there a confidence range on the result?</li>
        <li>Who writes the prompts, and how many are unbranded buyer questions?</li>
        <li>What are the fixes based on, and do they lead with llms.txt or schema? Our <Link href="/research/llms-txt-schema-evidence">evidence review</Link> covers those.</li>
      </ul>
      <p>
        For what one-time audits cost at each level, from automated scans to agency sprints, see{" "}
        <Link href="/ai-visibility-audit-cost">what an AI visibility audit costs</Link>. To do a first check yourself, follow{" "}
        <Link href="/guides/check-if-chatgpt-recommends-your-brand">how to check if ChatGPT recommends your brand</Link>, or run the{" "}
        <Link href="/#check">free check</Link>.
      </p>
    </Article>
  );
}
