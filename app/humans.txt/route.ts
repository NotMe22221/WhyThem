import { env } from "@/lib/env";
import { promo } from "@/lib/promos";

/** humans.txt (humanstxt.org): who builds the site. Also home to the hardest-to-find promo code. */
export function GET() {
  const body = `/* TEAM */
Founder: ${env.FOUNDER_NAME}
Site: https://www.whythem.dev

/* SITE */
Built with: Next.js, Postgres, Stripe
Answers from: ChatGPT, Gemini, Perplexity, Claude, Google AI Overviews (independent tool, not affiliated with any AI provider)

/* THANKS */
You read humans.txt. Almost nobody does.
Code ${promo("HUMANS30").code} takes 30% off any report at checkout. It works a limited number of times, so be quick.
`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
