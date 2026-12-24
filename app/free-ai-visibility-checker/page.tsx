import { Price } from "@/components/SlotPrice";
import Link from "next/link";
import { Article } from "@/components/Article";
import { TeaserForm } from "@/components/TeaserForm";
import { pageMeta } from "@/lib/seo";

const PATH = "/free-ai-visibility-checker";
const TITLE = "Free AI visibility checker: see who AI recommends instead of you";
const DESCRIPTION =
  "Free AI visibility check: 5 buyer questions asked live on ChatGPT and Perplexity in about 60 seconds, no sign-up. See who they name instead of you, and why.";

const SPARKTORO = "https://sparktoro.com/blog/new-research-ais-are-highly-inconsistent-when-recommending-brands-or-products-marketers-should-take-care-when-tracking-ai-visibility/";

export const metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: PATH });

export default function FreeAiVisibilityChecker() {
  return (
    <Article
      path={PATH}
      eyebrow="Free AI visibility checker"
      title={TITLE}
      description={DESCRIPTION}
      updated="2026-12-23"
      published="2026-12-23"
      lead={
        <>
          <p>
            WhyThem&apos;s free AI visibility check asks ChatGPT and Perplexity five questions your buyers ask, live with web search on, then shows how many of the 10
            answers mention you, which competitors they name instead, and a page they cite. It takes about 60 seconds, needs no sign-up, and every answer it collects is
            saved, so the result quotes what the engines actually said.
          </p>
          <p className="mt-3">
            Five questions is a quick check, not a verdict. AI answers change from run to run, so the paid reports ask 30 to 50 questions across five engines, several
            times where it matters.
          </p>
        </>
      }
      sources={[
        { label: "SparkToro: AIs are highly inconsistent when recommending brands or products (with Gumshoe)", url: SPARKTORO, date: "January 2026" },
        { label: "HubSpot AI Search Grader", url: "https://www.hubspot.com/ai-search-grader", date: "checked December 2026" },
        { label: "Ahrefs free AI visibility checker", url: "https://ahrefs.com/free-ai-visibility", date: "checked December 2026" },
        { label: "Semrush AI search visibility checker", url: "https://www.semrush.com/free-tools/ai-search-visibility-checker/", date: "checked December 2026" },
        { label: "Ahrefs: “best X” lists and ChatGPT citations", url: "https://ahrefs.com/blog/best-lists-research/", date: "December 2025" },
        { label: "WhyThem methodology", url: "https://www.whythem.dev/methodology", date: "December 2026" },
      ]}
      faq={[
        [
          "Is the free AI visibility check really free?",
          "Yes. It costs nothing, needs no account and no card. An email address is optional and only used to send you a copy, plus follow-ups if you tick the box. You can run up to three free checks a day.",
        ],
        [
          "Which country and language are the questions asked in?",
          "English, from a US location. If most of your buyers are elsewhere or ask in another language, treat the result as a US view. The paid reports use the same setting.",
        ],
        [
          "Why only ChatGPT and Perplexity?",
          "Cost and speed. Each extra engine adds time and API spend to a free result. The Snapshot and Pro Report add Gemini, Claude and Google AI Overviews. WhyThem does not cover Copilot, Meta AI, Grok or DeepSeek at any price.",
        ],
        [
          "Why did my result not change when I ran it again?",
          "If the same website was checked in the last three days, you see that saved result instead of a new run. This keeps the free check free. A paid report always runs fresh.",
        ],
        [
          "Can a free check tell me my ranking in ChatGPT?",
          "No, and no tool can give you a stable rank. Lists change on almost every run. What you can measure is how often you are mentioned across many questions and runs.",
        ],
      ]}
    >
      <div className="not-prose card mt-8 p-5">
        <p className="font-semibold">Run the free check</p>
        <p className="mt-1 text-sm text-muted">Enter your website. We write five buyer questions for your category and ask them live.</p>
        <div className="mt-4">
          <TeaserForm source="checker-page" />
        </div>
      </div>

      <h2>What the free check measures</h2>
      <p>
        You enter your website. WhyThem reads it, works out what you sell, and writes five questions a buyer would ask before they have a vendor in mind, such as
        &ldquo;best invoicing software for freelancers&rdquo; or &ldquo;alternatives to [a known competitor]&rdquo;. None of the questions name your brand. Each one is
        asked once on ChatGPT and once on Perplexity, with web search on, so you get 10 live answers.
      </p>
      <p>From those 10 answers, the result shows:</p>
      <ul>
        <li>
          <strong>Your mention count:</strong> how many of the 10 answers name you, for example &ldquo;3 of 10&rdquo;.
        </li>
        <li>
          <strong>Who they name instead:</strong> the competitors that came up, with how often each was named.
        </li>
        <li>
          <strong>A quote:</strong> what one engine said, word for word, with the question it was answering.
        </li>
        <li>
          <strong>A cited page:</strong> one page the engines leaned on in your category, often one that mentions competitors but not you.
        </li>
        <li>
          <strong>Three fixes</strong> to start with, ranked by the published evidence behind them.
        </li>
      </ul>
      <p>
        It does not cover Gemini, Claude or Google AI Overviews, it does not run any question twice, and it does not show the full list of cited pages. Those are in the
        paid reports.
      </p>

      <h2>How to read your result</h2>
      <p>
        Treat the number as a rough signal. AI assistants do not return a fixed list. In SparkToro and Gumshoe&apos;s January 2026 study of 2,961 runs across ChatGPT,
        Claude and Google&apos;s AI answers, the tools gave the same list of brands less than once in 100 runs, and the same list in the same order about once in 1,000.
        Their advice was to measure how often a brand appears across many questions and runs, not its position in one answer.
      </p>
      <p>Small samples are wide. Here is what a result of 10 answers can and cannot tell you:</p>
      <ul>
        <li>
          <strong>0 of 10:</strong> a strong sign you are rarely recommended for these questions. It is worth finding out why.
        </li>
        <li>
          <strong>3 of 10:</strong> your true rate on these questions could be anywhere from about 11% to 60% (a 95% confidence range). You show up, but you can&apos;t
          tell how often.
        </li>
        <li>
          <strong>8 of 10 or more:</strong> you are doing well on these five questions. Check that it holds on more questions and engines before you relax.
        </li>
      </ul>
      <p>
        The most useful part is often the competitor list and the cited page, not your own number. If one competitor shows up in most answers, read the page the engines
        cited. In Ahrefs&apos; December 2025 study of 750 recommendation prompts, &ldquo;best X&rdquo; blog lists made up 43.8% of the pages ChatGPT cited. If you are
        not on the lists the engines read, that usually explains a lot. Our guide to <Link href="/why-ai-recommends-your-competitor">why AI recommends your competitor</Link>{" "}
        goes through the other common reasons.
      </p>

      <h2>Free check vs Snapshot vs Pro Report</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th></th>
              <th>Free check</th>
              <th>Snapshot</th>
              <th>Pro Report</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Buyer questions</td>
              <td>5</td>
              <td>30</td>
              <td>50</td>
            </tr>
            <tr>
              <td>AI engines</td>
              <td>ChatGPT, Perplexity</td>
              <td>ChatGPT, Gemini, Perplexity, Claude, Google AI Overviews</td>
              <td>The same five, plus live web answers on the top 10 questions</td>
            </tr>
            <tr>
              <td>Runs per question</td>
              <td>Once per engine</td>
              <td>ChatGPT and Gemini twice; others once</td>
              <td>ChatGPT, Gemini and Perplexity 3 times; Claude and AI Overviews once</td>
            </tr>
            <tr>
              <td>Cited pages</td>
              <td>One shown</td>
              <td>The pages AI cites in your category</td>
              <td>Cited pages plus an outreach list with drafted pitches</td>
            </tr>
            <tr>
              <td>Fix plan</td>
              <td>Top 3 fixes</td>
              <td>Ranked 30/60/90-day plan</td>
              <td>Ranked plan, fact-check of what AI says about you, fix kit, free re-run</td>
            </tr>
            <tr>
              <td>Price</td>
              <td>$0</td>
              <td>
                <Price tier="snapshot" /> one-time (early-buyer price)
              </td>
              <td>
                <Price tier="pro" /> one-time (early-buyer price)
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Paid reports come with a 7-day money-back guarantee. You can see a complete Pro Report on a real company on the <Link href="/sample">sample page</Link>, and
        every price on the <Link href="/pricing">pricing page</Link>. How each engine is queried and how the confidence ranges are worked out is on the{" "}
        <Link href="/methodology">methodology page</Link>.
      </p>

      <h2>Other free AI visibility checkers, and what each measures</h2>
      <p>
        Several large SEO and marketing companies offer free checkers. They measure different things, so running two gives you a fuller picture. The details below are
        from each tool&apos;s own page, checked on December 23, 2026. Tools change, so check the page before you rely on a detail.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Tool</th>
              <th>You enter</th>
              <th>Engines</th>
              <th>What you get</th>
              <th>Limits</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>HubSpot AI Search Grader</td>
              <td>Company name, location, products or services, industry</td>
              <td>GPT-5.4 mini, Perplexity, Gemini</td>
              <td>A score out of 100 across sentiment, presence quality, brand recognition, share of voice and market competition</td>
              <td>No account; a short form to see the full report; one-time snapshot</td>
            </tr>
            <tr>
              <td>Ahrefs free AI visibility checker</td>
              <td>Brand name</td>
              <td>ChatGPT, Gemini, Perplexity, Copilot, Google AI Overviews, AI Mode</td>
              <td>Total mentions, mentions by platform, top 5 topics, top 5 cited domains and pages</td>
              <td>No sign-up; top 5 results per section; one-time snapshot</td>
            </tr>
            <tr>
              <td>Semrush AI search visibility checker</td>
              <td>Domain</td>
              <td>ChatGPT, Gemini, Google AI Mode, AI Overviews</td>
              <td>AI Visibility Score, mentions by platform, your most-cited pages, topics and prompts, estimated reach, competitor comparison</td>
              <td>No registration; 3 checks a day</td>
            </tr>
            <tr>
              <td>WhyThem free check</td>
              <td>Website</td>
              <td>ChatGPT, Perplexity</td>
              <td>Mentions in 10 live answers to 5 buyer questions, competitors named instead, a quote, a cited page, 3 fixes</td>
              <td>No sign-up; 3 checks a day; US English</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>Where each one fits best:</p>
      <ul>
        <li>
          <strong>HubSpot</strong> is the better fit if you want to know how the models describe your brand. Its page says it asks each model how it characterizes your
          brand based on its training data, and the score weighs sentiment most heavily.
        </li>
        <li>
          <strong>Ahrefs</strong> covers the most engines, including Copilot and AI Mode, which WhyThem does not. Its prompts are built from real search data, and it
          lists top cited domains and pages.
        </li>
        <li>
          <strong>Semrush</strong> starts from your domain and shows which of your own pages get cited, plus a competitor comparison.
        </li>
        <li>
          <strong>WhyThem</strong> is built around one question: who gets recommended instead of you when a buyer asks without naming a brand, and what page did the
          engine read. The answers are live, with web search on, and in the paid reports you can open every one.
        </li>
      </ul>

      <h2>What to do next</h2>
      <ol>
        <li>
          <strong>Read the answers, not just the score.</strong> Look at which competitor keeps coming up and what the engine says about them. That wording often tells you
          what the engines think matters in your category.
        </li>
        <li>
          <strong>Open the cited page.</strong> If it is a &ldquo;best X&rdquo; list or review site that leaves you out, that page is a concrete target: ask the author to
          consider you, or get reviewed there.
        </li>
        <li>
          <strong>Widen the sample by hand if you want.</strong> Our step-by-step guide on{" "}
          <Link href="/guides/check-if-chatgpt-recommends-your-brand">how to check if ChatGPT recommends your brand</Link> shows how to run 10 to 20 questions yourself
          and track the results in a spreadsheet. It costs nothing but an hour or two.
        </li>
        <li>
          <strong>Buy a report only if the check raised a real question.</strong> If you were named in most answers and the competitors look right, you may not need
          one. If you were missing, the <Link href="/pricing">Snapshot or Pro Report</Link> tells you how often across five engines and what to fix first. Our guide to{" "}
          <Link href="/ai-visibility-audit-cost">what an AI visibility audit costs</Link> compares one-time reports with monitoring tools, and{" "}
          <Link href="/compare">this comparison</Link> covers when a subscription is the better fit.
        </li>
      </ol>
      <p>
        No tool, including this one, can guarantee that an AI assistant will recommend you. What a check can do is show you where you stand today and which pages the
        engines are reading.
      </p>
    </Article>
  );
}
