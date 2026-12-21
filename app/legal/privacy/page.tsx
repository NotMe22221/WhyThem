import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy policy — WhyThem" };

export default function Privacy() {
  return (
    <article className="prose-page mx-auto max-w-3xl px-5 py-16">
      <h1>Privacy policy</h1>
      <p>Last updated: December 2026. This is a plain-language template; have it reviewed before relying on it.</p>
      <h2>What we collect</h2>
      <ul>
        <li>The website address you submit and the public pages we read from it.</li>
        <li>Your email address, to deliver your report.</li>
        <li>Payment details are handled by Stripe; we never see or store your card number.</li>
        <li>Basic usage events (e.g. &ldquo;report viewed&rdquo;) and your IP address for rate limiting and abuse prevention.</li>
      </ul>
      <h2>How we use it</h2>
      <ul>
        <li>To produce and deliver your report and answer your questions.</li>
        <li>To send you a re-run reminder if you bought one. No marketing emails without your consent.</li>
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
    </article>
  );
}
