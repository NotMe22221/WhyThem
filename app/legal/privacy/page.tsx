import { pageMeta } from "@/lib/seo";
import type { Metadata } from "next";
import { POSTAL_ADDRESS, SUPPORT_EMAIL } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Privacy policy",
  description: "What WhyThem collects to build your AI visibility report (your domain, optional email, the AI answers we collect), who processes it, and how to delete it.",
  path: "/legal/privacy",
});

export default function Privacy() {
  return (
    <article className="prose-page mx-auto max-w-3xl px-5 pt-10 pb-20 sm:pt-14">
      <p className="kicker">Legal</p>
      <h1>Privacy policy</h1>
      <p className="not-prose mt-4 text-sm text-muted">Last updated: December 22, 2026.</p>
      <h2>What we collect</h2>
      <ul>
        <li>The website address you submit and the public pages we read from it.</li>
        <li>Your email address, if you give it, to deliver your report and results.</li>
        <li>Payment details are handled by Stripe; we never see or store your card number.</li>
        <li>Basic usage events (e.g. &ldquo;report viewed&rdquo;) and your IP address for rate limiting and abuse prevention.</li>
      </ul>
      <h2>How we use it</h2>
      <ul>
        <li>To produce and deliver your report and answer your questions.</li>
        <li>To send you a re-run reminder if you bought one.</li>
        <li>
          Follow-up emails only if you tick the box asking for them: short emails with tips about your free check, a link to your saved checkout plus one
          reminder if you leave checkout unfinished, and occasional product news and price changes (for example when an early-buyer price goes up, or a launch
          offer). A few emails at most, never daily. If you ticked the box before December 29, 2026, it covered only the two tips emails or the checkout reminder,
          and that is all we send you. If you buy a report, we may also send one email asking for feedback and, after
          a Snapshot, one offer to upgrade it. Every one has a one-click unsubscribe.
        </li>
      </ul>
      <h2>Who processes it</h2>
      <p>
        To build your report we send questions about your category (not your email) to AI providers and data providers: OpenAI, Anthropic, Perplexity, Google (via
        DataForSEO), and Context.dev for website analysis. Email is sent via Resend. Payments via Stripe. Hosting via Vercel and Neon.
      </p>
      <h2>Retention</h2>
      <p>Reports are kept so you can access them later. Ask us to delete your report and data at any time by replying to any of our emails.</p>
      <h2>Your rights</h2>
      <p>You can request access to, correction of, or deletion of your personal data at any time.</p>
      <h2>Contact</h2>
      <p>
        {SUPPORT_EMAIL ? <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> : "Reply to any email from us."}
        {POSTAL_ADDRESS ? <> · {POSTAL_ADDRESS}</> : null}
      </p>
    </article>
  );
}
