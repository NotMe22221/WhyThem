import Link from "next/link";
import { OFFER } from "@/lib/offer-copy";
import { Article } from "@/components/Article";
import { JsonLd } from "@/components/JsonLd";
import { env } from "@/lib/env";
import { ONE_LINER, organizationLd, pageMeta } from "@/lib/seo";
import { POSTAL_ADDRESS, SUPPORT_EMAIL } from "@/lib/site";

const PATH = "/about";
const TITLE = "About WhyThem: who makes it and how it works";
const DESCRIPTION =
  "WhyThem is an independent AI search visibility tool launched in December 2026. One-time reports on who ChatGPT, Perplexity, Gemini, Claude and Google AI Overviews recommend.";

export const metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: PATH });

export default function About() {
  return (
    <Article
      path={PATH}
      eyebrow="About"
      title={TITLE}
      description={DESCRIPTION}
      updated="2026-12-23"
      published="2026-12-23"
      lead={
        <p>
          {ONE_LINER} Reports are one-time purchases (current prices on the <Link href="/pricing">pricing page</Link>), and the 60-second check is free.
        </p>
      }
      sources={[{ label: "WhyThem methodology", url: "https://www.whythem.dev/methodology" }]}
      cta="check"
    >
      <h2>Who makes it</h2>
      <p>
        WhyThem was launched in December 2026 by {env.FOUNDER_NAME.replace(/^The /, "the ")}. It started from a simple observation: founders kept judging their AI visibility from a single ChatGPT
        screenshot, and one answer tells you almost nothing, because ask again and you get a different list.
      </p>

      <h2>What it does</h2>
      <ul>
        <li>Works out the questions your buyers ask before they have a vendor in mind, and lets you edit them.</li>
        <li>Asks those questions live, with web search on, in ChatGPT, Gemini, Perplexity, Claude and Google AI Overviews, several times where it matters.</li>
        <li>Reports how often each brand is mentioned, with a confidence range, the pages the engines cite, and what they say about you.</li>
        <li>Ranks the fixes by the strength of the published evidence behind them, and drafts the pages and pitches on the Pro Report.</li>
      </ul>
      <p>
        {OFFER.proof} The full method, including how many times each engine is asked, is on the <Link href="/methodology">methodology page</Link>.
      </p>

      <h2>How we make money</h2>
      <p>
        One-time reports, a done-for-you service and agency packs. No ads, no affiliate fees, no subscriptions, and nothing in a report or a leaderboard can be paid for.
        Snapshot and Pro reports have a 7-day money-back guarantee.
      </p>

      <h2>Independence</h2>
      <p>
        WhyThem is not affiliated with OpenAI, Google, Anthropic, Perplexity or any other AI provider, and is not paid by any brand that appears in a report. ChatGPT,
        Gemini, Claude, Perplexity and Google are trademarks of their owners.
      </p>

      <h2>Contact</h2>
      <p>
        {SUPPORT_EMAIL ? (
          <>
            Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
            {POSTAL_ADDRESS ? ` · ${POSTAL_ADDRESS}` : ""}.
          </>
        ) : (
          "Use the contact details in our terms of service."
        )}{" "}
        Press and partners: logos and product screenshots are available on request.
      </p>
      <JsonLd data={{ ...organizationLd(SUPPORT_EMAIL), ...(env.FOUNDER_NAME.includes("team") ? {} : { founder: { "@type": "Person", name: env.FOUNDER_NAME } }) }} />
    </Article>
  );
}
