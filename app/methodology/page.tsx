import { pageMeta } from "@/lib/seo";
import type { Metadata } from "next";
import { SCORE_WEIGHTS } from "@/lib/analysis/scoring";
import { EVIDENCE } from "@/lib/analysis/recommendations";
import { TeaserForm } from "@/components/TeaserForm";

export const metadata: Metadata = pageMeta({
  title: "How we measure AI search visibility (methodology)",
  description:
    "Buyer questions asked live in ChatGPT, Perplexity, Gemini, Claude and Google AI Overviews, up to 3 runs each, with 95% confidence ranges, caveats and sources.",
  path: "/methodology",
});

export default function Methodology() {
  return (
    <article className="prose-page mx-auto max-w-3xl px-5 pt-10 pb-20 sm:pt-14">
      <p className="kicker">Methodology</p>
      <h1>How we measure AI search visibility</h1>
      <p className="lead">
        AI answers change from one run to the next, so a single screenshot of ChatGPT proves very little. We ask many buyer questions, several times, across several engines,
        and report how often you appear — with a confidence range — rather than a single &ldquo;rank&rdquo;.
      </p>

      <h2>1. Your buyers&apos; questions</h2>
      <p>
        We read your website (via Context.dev) to understand what you sell, who you sell to, and where. We then write 30–50 questions real buyers ask before they have a
        vendor in mind — &ldquo;best X for Y&rdquo;, &ldquo;alternatives to Z&rdquo;, &ldquo;how do I solve problem P&rdquo; — plus a few comparison and brand questions. You
        can edit every question before the run.
      </p>

      <h2>2. The engines</h2>
      <ul>
        <li>
          <b>ChatGPT and Gemini (apps)</b> — collected from the consumer apps via a SERP-data provider, so you see what users see, including cited sources.
        </li>
        <li>
          <b>Google AI Overviews</b> — the AI summary at the top of Google results (US). Some questions don&apos;t trigger an Overview; we report that separately rather than as
          a miss.
        </li>
        <li>
          <b>Perplexity</b> and <b>Claude</b> — via their official APIs with web search on.
        </li>
        <li>
          <b>Live web answer</b> (Pro) — a grounded answer built from fresh web results by Context.dev.
        </li>
      </ul>
      <p>
        <b>How many times we ask.</b> Pro Report: ChatGPT, Gemini and Perplexity answer every question 3 times; Claude and Google AI Overviews once; live web answers
        cover the top 10 questions. Snapshot: ChatGPT and Gemini twice, the other engines once. Free check: 5 questions, once each on ChatGPT and Perplexity.
      </p>
      <p>Each report labels exactly how each engine was collected. If an engine fails, we show it as unavailable and re-run it free — we never fill gaps with guesses.</p>

      <h2>3. Reading the answers</h2>
      <p>
        We find every brand named in each answer with exact name and domain matching, then a language model classifies each mention (recommended, listed, compared, or
        warned against), its tone, and the sentences quoted in the report. Brands AI mentions that weren&apos;t on your list are flagged as &ldquo;discovered&rdquo;.
      </p>

      <h2>4. Metrics</h2>
      <ul>
        <li>
          <b>Mention rate</b> — share of answers that mention you, with a 95% Wilson confidence range.
        </li>
        <li>
          <b>Share of voice</b> — your mentions as a share of all tracked-brand mentions.
        </li>
        <li>
          <b>Citation rate</b> — share of answers that link to your own site.
        </li>
        <li>
          <b>Sentiment</b> — average tone of the sentences about you.
        </li>
      </ul>
      <p>
        The <b>AI Visibility Score</b> (0–100) = {SCORE_WEIGHTS.mention * 100}% mention rate + {SCORE_WEIGHTS.sov * 100}% share of voice relative to the category leader +{" "}
        {SCORE_WEIGHTS.citation * 100}% citation rate + {SCORE_WEIGHTS.sentiment * 100}% sentiment + {SCORE_WEIGHTS.tech * 100}% technical checks. Bands: 0–19 Invisible, 20–39
        Rarely mentioned, 40–59 In the conversation, 60–79 Frequently recommended, 80+ Category leader.
      </p>

      <h2>5. Recommendations</h2>
      <p>Fixes are ranked by strength of evidence (reviewed December 2026), not by how easy they are to sell:</p>
      <ol>
        <li>Earned coverage on the third-party pages AI already cites: &ldquo;best of&rdquo; lists, review sites for your type of business, and the threads it quotes.</li>
        <li>YouTube: third-party reviews and comparisons, the signal most strongly linked to AI visibility in large studies.</li>
        <li>Technical blockers: AI search crawlers blocked in robots.txt, content that only appears with JavaScript, pages missing from Bing or Google.</li>
        <li>Your own pages that answer the exact buyer questions: comparison, alternatives and pricing pages, and correcting facts AI gets wrong.</li>
        <li>Reddit and Wikipedia where they&apos;re cited for you (their weight varies a lot by engine).</li>
        <li>Optional hygiene, clearly labelled: statistics and quotes, schema markup and llms.txt, none of which has a proven effect on today&apos;s engines.</li>
      </ol>

      <h2>Caveats</h2>
      <ul>
        <li>AI answers vary between runs and over time. Results are a snapshot of the collection date.</li>
        <li>API answers can differ from logged-in app answers (memory, location, personalisation).</li>
        <li>No one can guarantee AI will recommend you. We show where you stand and what the evidence says to do.</li>
      </ul>

      <h2>Independence and coverage</h2>
      <p>
        WhyThem is independent and not affiliated with OpenAI, Google, Anthropic, Perplexity or any other AI provider. Every question is asked in English from a US
        location; results for buyers in other countries or languages may differ. Microsoft Copilot, Meta AI, Grok and DeepSeek are not covered yet.
      </p>

      <h2>Sources</h2>
      <p>Sources checked: December 23, 2026.</p>
      <ul>
        {Object.values(EVIDENCE).map((e) => (
          <li key={e.url}>
            {e.claim}{" "}
            <a href={e.url} target="_blank" rel="noreferrer">
              {e.source}
            </a>
          </li>
        ))}
      </ul>

      <section id="check" aria-labelledby="m-check-h" className="not-prose card mt-14 scroll-mt-24 p-5 sm:p-6">
        <h2 id="m-check-h" className="text-xl font-semibold tracking-tight">
          See it on your own company: free, about 60 seconds
        </h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          The free check asks 5 buyer questions once each on ChatGPT and Perplexity: a small sample, labelled as one. Full reports use the method above.{" "}
          <a href="/sample" className="btn-link">
            See a sample report
          </a>
        </p>
        <div className="mt-5">
          <TeaserForm source="methodology" compact />
        </div>
      </section>
    </article>
  );
}
