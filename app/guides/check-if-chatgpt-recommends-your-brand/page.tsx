import Link from "next/link";
import { Article } from "@/components/Article";
import { pageMeta } from "@/lib/seo";

const PATH = "/guides/check-if-chatgpt-recommends-your-brand";
const TITLE = "How do I check if ChatGPT recommends my brand?";
const DESCRIPTION =
  "A free, by-hand method: 10-20 unbranded buyer questions, a clean ChatGPT session with search on, 3 runs each, and a simple table to work out your mention rate.";

const SPARKTORO = "https://sparktoro.com/blog/new-research-ais-are-highly-inconsistent-when-recommending-brands-or-products-marketers-should-take-care-when-tracking-ai-visibility/";

const PATTERNS: [string, string][] = [
  ["Best [category] for [audience]", "best invoicing software for freelancers"],
  ["[Category] for [use case or constraint]", "invoicing tool that handles multiple currencies"],
  ["Alternatives to [competitor]", "alternatives to [the market leader in your category]"],
  ["[Problem] without [pain]", "how do I chase unpaid invoices without awkward emails"],
  ["Which [category] should I pick if [situation]", "which invoicing app should I use if I bill hourly"],
];

const CSV_HEADER = "date,engine,question,run,mentioned (Y/N),competitors named,pages cited,what it said about us";

export const metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: PATH });

export default function CheckIfChatGptRecommendsYourBrand() {
  return (
    <Article
      path={PATH}
      eyebrow="Guide"
      title={TITLE}
      description={DESCRIPTION}
      updated="2026-12-23"
      published="2026-12-23"
      lead={
        <>
          <p>
            Ask ChatGPT 10 to 20 questions your buyers ask without naming any brand, in a temporary, unpersonalized chat with web search on. Run each question at least
            three times, then count how often you are named and which pages it cites. That count, divided by the number of answers, is your mention rate.
          </p>
          <p className="mt-3">
            One answer proves little: in SparkToro and Gumshoe&apos;s January 2026 study, AI tools gave the same list of brands less than once in 100 runs. Repeat the same
            questions on Perplexity, Gemini, Claude and Google AI Overviews for the full picture.
          </p>
        </>
      }
      sources={[
        { label: "SparkToro: AIs are highly inconsistent when recommending brands or products (with Gumshoe)", url: SPARKTORO, date: "January 2026" },
        { label: "OpenAI Help Center: Temporary chat in ChatGPT", url: "https://help.openai.com/en/articles/8914046-temporary-chat-faq", date: "checked December 2026" },
        { label: "OpenAI Help Center: Searching the web with ChatGPT", url: "https://help.openai.com/en/articles/9237897-chatgpt-search", date: "checked December 2026" },
        { label: "Ahrefs: “best X” lists and ChatGPT citations", url: "https://ahrefs.com/blog/best-lists-research/", date: "December 2025" },
        { label: "WhyThem methodology", url: "https://www.whythem.dev/methodology", date: "December 2026" },
      ]}
      faq={[
        [
          "How many times should I run each question?",
          "At least three times, each in a new chat, for a rough read. SparkToro's researchers suggested 60 to 100 runs per prompt for a reliable number on a single prompt. Most teams get a better picture from more questions run three times than from a few questions run many times.",
        ],
        [
          "Is a logged-out answer the 'real' answer?",
          "There is no single real answer, because the list changes from run to run. A logged-out or unpersonalized chat just keeps your own history, memories and custom instructions out of the result, so it is closer to what a new buyer sees.",
        ],
        [
          "Can I just ask ChatGPT whether it recommends my brand?",
          "No. A question that names you will almost always mention you, and it tells you nothing about what a buyer sees when they ask about the category. Use questions that name no brand, or only a competitor.",
        ],
        [
          "How often should I re-check?",
          "Monthly is enough for most companies, plus once a few weeks after a big change such as a new comparison page or a mention on a major list. Use the same questions each time so the numbers are comparable.",
        ],
      ]}
    >
      <h2>What you need</h2>
      <ul>
        <li>A spreadsheet (Google Sheets or Excel).</li>
        <li>A ChatGPT account, or none at all: OpenAI says people who are not signed in can also use web search.</li>
        <li>One to two hours for ChatGPT alone, and roughly the same again for each other assistant you add.</li>
      </ul>

      <h2>Step 1: Write 10 to 20 buyer questions that name no brand</h2>
      <p>
        Write the questions a buyer types before they have a vendor in mind. Leave your brand out. If a question contains your name, the answer will mention you, and
        the test is worthless. Mix these patterns:
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Pattern</th>
              <th>Example (for an invoicing tool)</th>
            </tr>
          </thead>
          <tbody>
            {PATTERNS.map(([p, e]) => (
              <tr key={p}>
                <td>{p}</td>
                <td>&ldquo;{e}&rdquo;</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Good sources for real wording: your sales call notes, support tickets, the &ldquo;People also ask&rdquo; box in Google, and threads where people ask for
        recommendations in your category. Write each question the way a buyer would, not the way your homepage would. Then freeze the list. If you change the wording
        between checks, you can&apos;t compare the results.
      </p>

      <h2>Step 2: Use a clean session with search on</h2>
      <p>Your own history changes the answers. Remove it before you start:</p>
      <ul>
        <li>
          <strong>Use a temporary chat and choose Unpersonalized.</strong> OpenAI&apos;s help center says the unpersonalized option turns off memory, custom
          instructions and plugins for that chat. You pick it before your first message. Logging out works too.
        </li>
        <li>
          <strong>Turn web search on.</strong> In ChatGPT, open the + menu in the message box and select Web search before you send the question. Buyers who use search
          see answers built from current web pages, and you want to see which pages those are. If the answer has no sources under it, it came from the model&apos;s
          training data instead.
        </li>
        <li>
          <strong>Mind your location.</strong> OpenAI says ChatGPT may use an approximate location based on your IP address, and a VPN can change it. Check from the
          country your buyers are in, and if your business is local, put the city in the question.
        </li>
      </ul>

      <h2>Step 3: Run each question at least three times</h2>
      <p>
        Start a new temporary chat for each run, so earlier answers in the conversation don&apos;t steer the next one. Three runs per question is the minimum for a rough
        read. Fifteen questions run three times gives you 45 answers, which is enough to see a pattern.
      </p>

      <h2>Step 4: Record every answer in a tracking table</h2>
      <p>Use one row per answer. This is the template (the rows below are an illustration, not real data):</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Engine</th>
              <th>Question</th>
              <th>Run</th>
              <th>Mentioned?</th>
              <th>Competitors named</th>
              <th>Pages cited</th>
              <th>What it said about you</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>2026-12-23</td>
              <td>ChatGPT</td>
              <td>best invoicing software for freelancers</td>
              <td>1</td>
              <td>N</td>
              <td>Brand A, Brand B, Brand C</td>
              <td>a &ldquo;best invoicing apps&rdquo; list on a review blog</td>
              <td>(not mentioned)</td>
            </tr>
            <tr>
              <td>2026-12-23</td>
              <td>ChatGPT</td>
              <td>best invoicing software for freelancers</td>
              <td>2</td>
              <td>Y</td>
              <td>Brand A, Brand C</td>
              <td>the same list, a forum thread</td>
              <td>&ldquo;good for multi-currency billing&rdquo;</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>To start a sheet, paste this header row into cell A1 and split it on commas:</p>
      <pre className="not-prose mt-5 overflow-x-auto rounded-xl border border-line bg-white p-4 font-mono text-[13px] leading-relaxed" tabIndex={0}>
        <code>{CSV_HEADER}</code>
      </pre>
      <p>
        Record the position in the list only if you must. Lists are so unstable that position tells you very little. SparkToro found the same list in the same order
        about once in 1,000 runs. The &ldquo;what it said about you&rdquo; column matters more than it looks: it catches wrong prices, old features and outdated
        descriptions.
      </p>

      <h2>Step 5: Work out your mention rate</h2>
      <p>
        <strong>Mention rate = answers that name you ÷ total answers.</strong> If you were named in 9 of 45 answers, your mention rate is 20%. Do the same for each
        competitor. That shows who the engine favours, and by how much.
      </p>
      <p>
        Keep the sample size in mind. With 45 answers, a 20% rate has a 95% confidence range of about 11% to 34%. A move from 20% to 25% next month may be noise; a move
        from 0% to 30% is not. Break the rate down by question pattern too: many brands show up for &ldquo;alternatives to&rdquo; questions and vanish on &ldquo;best
        for&rdquo; questions, or the other way round.
      </p>

      <h2>Step 6: Repeat on Perplexity, Gemini, Claude and Google AI Overviews</h2>
      <p>
        Your buyers don&apos;t all use ChatGPT. Run the same frozen list on the other assistants, with the same rules: a fresh, unpersonalized session, web search on
        where the assistant offers it, and at least three runs. For Google AI Overviews, search the question in a private browser window and note whether an AI
        Overview appears at all. Record &ldquo;no overview&rdquo; as its own result rather than skipping the row. Add an engine column filter to your sheet, so you can
        see the mention rate per assistant.
      </p>

      <h2>Step 7: Read the pages the engines cite</h2>
      <p>
        The cited pages explain the answer. In Ahrefs&apos; December 2025 study of 750 recommendation prompts, &ldquo;best X&rdquo; blog lists made up 43.8% of the
        pages ChatGPT cited. Sort your &ldquo;pages cited&rdquo; column and count which pages come up most. If the top ones list your competitors and not you, those
        pages are where to start. Our guide to <Link href="/why-ai-recommends-your-competitor">why AI recommends your competitor</Link> covers what to do about it.
      </p>

      <h2>Pitfalls that make the results wrong</h2>
      <ul>
        <li>
          <strong>Personalisation.</strong> A normal logged-in chat can use your memories and custom instructions. If ChatGPT knows you work at your company, it may
          mention you more.
        </li>
        <li>
          <strong>Location.</strong> Checking from the wrong country, or through a VPN, can change which brands and pages come up.
        </li>
        <li>
          <strong>Branded prompts.</strong> &ldquo;Is [your brand] any good?&rdquo; will mention you every time. It is useful for checking facts, not for measuring
          visibility.
        </li>
        <li>
          <strong>One screenshot.</strong> A single answer, good or bad, is one draw from a changing list. Don&apos;t celebrate it or panic over it.
        </li>
        <li>
          <strong>Changing questions.</strong> New wording each month means you can&apos;t tell whether the change came from you or from the question.
        </li>
        <li>
          <strong>Search off.</strong> Without web search you are measuring training data, which can be months old. Note which mode you used.
        </li>
      </ul>

      <h2>When to automate it</h2>
      <p>
        By hand, 15 questions run three times on five assistants is 225 answers to copy and read. That is a long afternoon, and you will want to repeat it. Doing it
        yourself is a good way to learn how the engines behave, and it costs nothing.
      </p>
      <p>If you&apos;d rather not, there are two honest options:</p>
      <ul>
        <li>
          <Link href="/#check">WhyThem&apos;s free check</Link> runs five buyer questions on ChatGPT and Perplexity in about 60 seconds, with no sign-up. It is a quick
          first look, not a full measurement. <Link href="/free-ai-visibility-checker">Here is what it measures</Link>, and how it compares with other free checkers.
        </li>
        <li>
          The <Link href="/pricing">Snapshot ($49) and Pro Report</Link> run 30 or 50 questions across ChatGPT, Gemini, Perplexity, Claude and Google AI Overviews,
          repeat the main engines two or three times, and give a mention rate with a confidence range, the cited pages and a ranked fix plan. They are one-time reports;
          if you need to track hundreds of prompts every week, a monitoring subscription fits better (see <Link href="/compare">our comparison</Link>).
        </li>
      </ul>
      <p>
        Either way, the method is the one on this page. You can read exactly how WhyThem asks the questions on the <Link href="/methodology">methodology page</Link>,
        or look at a full <Link href="/sample">sample report</Link>.
      </p>
    </Article>
  );
}
