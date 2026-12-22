# WhyThem launch plan (Hackmas: Dec 21 → Jan 20)

The goal is profit, so start with the channels that cost nothing. Every dollar spent on ads is subtracted from your score.

## Who buys

| Buyer | Why they pay | Offer to lead with |
|---|---|---|
| SaaS founders and marketers at 5–200-person B2B companies | "ChatGPT recommends our competitor" is a board-level worry in 2026 | Free check → $149 Pro |
| Small SEO and content agencies (1–20 people) | Clients ask for "AI search" and they have nothing to sell | $399 10-pack, which works out to $39.90 a report they resell for $300+ |
| Funded startups after a launch | They need to show up in "best X tools" answers | Pro + re-run add-on |

Lead with the **agency pack** and its free trial report. One agency sale ($399) is worth eight Snapshots.

## Week 1 (Dec 21–27): foundations and the first 50 warm touches

1. **Sample report.**
   - Go to `/admin` → **Run sample report** on a well-known company in your niche (for example a popular scheduling or CRM tool).
   - Link to it everywhere.
2. **Founder presence.**
   - Set `FOUNDER_NAME` in Vercel.
   - Add one sentence about who you are to the homepage FAQ "Who's behind this?". A real name builds trust at launch.
3. **Your own network.**
   - Run free checks for 20–30 companies you know, from `/admin/prospects`.
   - Send each founder their result personally: LinkedIn DM, email, or Slack communities you're already in.
4. **Post once on LinkedIn and X** (drafts below). Use a screenshot of a real result with the company's permission, or your own site's result.

## Weeks 2–3 (Dec 28 – Jan 10): outbound with the prospects tool

**The daily loop takes about 45 minutes:**

1. Find 15 companies:
   - G2 / Capterra category pages
   - Recent Product Hunt launches
   - "Best X tools" listicles in a niche (the companies listed lower down are hungry)
   - Agencies from Clutch or Google "SEO agency + city"
2. Paste them into `/admin/prospects` with a first name and email.
3. After about 2 minutes, review each draft. Edit the first line so it sounds like you, then send it from your own inbox.
4. Mark each one **sent**. Follow up once after 3–4 days with a single line: "Did you get a chance to look? Happy to run the full report on 50 questions if useful."

**Cold-email rules (deliverability and law):**
- Send from a secondary domain you own (for example `getwhythem.com`), not your main one. Warm it up and keep to 20–30 a day at first.
- Plain text, one link, no images. The drafts are already like this.
- **CAN-SPAM (US):** include a physical postal address in your signature and honour opt-outs. The drafts already include "reply 'no' and I won't follow up".
- **EU/UK:** B2B outreach needs a legitimate-interest basis. Be careful with EU contacts, or skip them.
- Never buy lists. Never send the same email to hundreds of people.

**Agencies get a different first line:**

> I ran your client-facing AI visibility check on {agency}.com itself. ChatGPT recommended {competitor} in X of 10 answers. We make white-label versions of this report for agencies: $49.90 each, your logo, no subscription. Want 2 free ones to try on a client?

Giving an agency 2 free reports is fine as a sales cost. Create them from your own agency account. They're not purchases, so they don't affect verified revenue.

## Launch posts (edit into your own voice)

**LinkedIn / X:**

> I asked ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews the questions buyers ask before choosing a {category} tool.
>
> {Competitor} came up in 82% of answers. {Brand} came up in 18%.
>
> The reason usually isn't your website. It's the 5–10 "best of" lists, review pages and Reddit threads the AI reads first.
>
> I built a free check that shows who AI recommends instead of you, and which pages it's reading: whythem.vercel.app (60 seconds, no card).

**Indie Hackers / Hacker News "Show":**

> Show: WhyThem. See who ChatGPT recommends instead of you (one-time report, no subscription)
>
> Explain the method (many questions × engines × runs, confidence ranges, cited-source mapping), why it's one-time instead of $99/mo monitoring, and what you learned. These communities reward honesty about the build.

**Reddit:** only post where self-promotion is allowed (r/SaaS weekly threads, r/startups "share your startup" threads). Answer "how do I get mentioned by ChatGPT?" questions helpfully first, and mention the tool only if it's relevant.

## Week 4 (Jan 11–20): convert and collect

- Email everyone who ran a free check but didn't buy:
  - Use their teaser link and the exact numbers.
  - Optionally add a deadline offer before Jan 20, created as a Stripe promotion code.
  - Use the reply-style tone, not marketing.
- Ask every buyer for one sentence of feedback. Add real quotes, with permission, to the homepage. Never invent testimonials (FTC rule, Oct 2024).
- Check `/admin` every day: profit, engine failures, refunds.

## Numbers to watch

| Metric | Target | Where to see it |
|---|---|---|
| Free checks run (organic + outreach) | 30+ a day by week 2 | `/admin` funnel |
| Outreach reply rate | 5–10% | Prospects status |
| Free check → paid | 3–5% | `/admin` funnel (`teaser_started` vs `order_paid`) |
| Cost per free check | Cents | `/admin` costs by provider |
| Refunds | 0 | `/admin` |

Example: at 30 checks a day, 4% conversion and an average order of about $150, revenue is about $180 a day before costs. One agency pack a week adds about $500.
