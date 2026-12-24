# WhyThem launch plan (Hackmas: Dec 21 → Jan 20)

The goal is profit, so start with the channels that cost nothing. Every dollar spent on ads is subtracted from the score.

The day-by-day checklist is `marketing/LAUNCH_WEEK.md`; post and email templates are in `marketing/LAUNCH_KIT.md`; Product Hunt is in `marketing/PRODUCT_HUNT.md`. This file covers who buys, the daily outreach loop and the cold-email rules.

## Who buys

| Buyer | Why they pay | Offer to lead with |
|---|---|---|
| SaaS founders and marketers at 5–200-person B2B companies | "ChatGPT recommends our competitor" is a board-level worry in 2026 | Free check → Pro Report (from $49, early-buyer pricing) |
| Small SEO and content agencies (1–20 people) | Clients ask for "AI search" and they have nothing to sell yet | One free white-label report, then the 10-pack ($399, $39.90 a report) |
| Funded startups after a launch | They need to show up in "best X tools" answers | Pro Report, or done-for-you (from $199) |

Lead with the **agency pack** and its free trial report. One 10-pack ($399) is worth eight Pro Reports at the starting price.

**How to position the agency offer.** Agencies compare us with monthly agency tools (for example, Knowatoa's white-label audit plan is $99 a month for 20 audits; SE Visible's Agency plan is $319–$399 a month; prices checked Dec 24 2026 on knowatoa.com/pricing and visible.seranking.com/pricing). Don't fight them on engines or data volume. WhyThem is the **per-client audit**: no seat, no monthly fee, credits that never expire, under your logo, for the few prospects and renewals a month where an audit wins the deal. "Use both if you track monthly" is an honest answer.

## Prices (as on https://www.whythem.dev/pricing)

- Free check: 5 questions on ChatGPT + Perplexity, about 60 seconds, no sign-up.
- Snapshot from $9, Pro Report from $49, done-for-you from $199. Each goes up $30 after every 10 real paid sales, to a maximum of $500. Quote the price on /pricing on the day you write.
- Agency packs (fixed): $129 for 3, $399 for 10, $999 for 25 Snapshots + 5 Pro. One free trial report per agency.

## Week 1 (Dec 21–27): foundations and the first warm touches

1. **Sample report.** `/admin` → **Create the public sample report** (about $6). Link to `/sample` everywhere.
2. **Founder presence.** Set `FOUNDER_NAME` in Vercel and add one sentence about who you are to the "Who's behind this?" FAQ. A real name builds trust at launch.
3. **Your own network.** Run free checks for 20–30 companies you know, from `/admin/prospects`, and send each founder their result personally (LinkedIn DM, email, or Slack communities you're already in).
4. **Post once on LinkedIn and X** (`marketing/SOFT_LAUNCH.md`). Use a screenshot of a real result only with the company's permission, or your own site's result.

## Weeks 2–3 (Dec 28 – Jan 10): outbound with the prospects tool

**The daily loop takes about 45 minutes** (15 a day from Jan 4; lighter over the holidays):

1. Find 15 companies:
   - G2 / Capterra category pages
   - Recent Product Hunt launches
   - "Best X tools" listicles in a niche (the companies listed lower down are hungry)
   - Agencies from Clutch or Google "SEO agency + city"
2. Paste them into `/admin/prospects`, with a first name and a contact route for each.
3. After about 2 minutes, review each draft. Edit the first line so it sounds like you, check the footer below is on it, then send it from your own inbox.
4. Mark each one **sent**. Follow up once after 3–4 days with a single short note, then stop.

**Cold-email rules (deliverability and law):**
- Send from a secondary domain you own (for example `getwhythem.com`), not your main one. Warm it up and keep to 20–30 a day at first.
- Plain text, one link, no images.
- **Every cold email ends with this footer.** CAN-SPAM requires a valid physical postal address and an opt-out in every commercial email, including business-to-business; CASL (Canada) requires your business name, a current mailing address plus an email or website, and an unsubscribe mechanism:

  > [your name], WhyThem · https://www.whythem.dev
  > [your postal address]
  > Not relevant? Reply "unsubscribe" and I won't email you again.

  Use the same address as `POSTAL_ADDRESS` in Vercel (a PO box or virtual mailbox is fine).
- Honour opt-outs the same day (the legal limit is 10 business days in the US and Canada) and set that prospect to **skip** so they're never emailed again.
- **Canada:** only addresses the person or company published themselves, with no "no unsolicited email" note, about something relevant to their role. **Australia / New Zealand:** contact forms, or role addresses they publish themselves; record where you found each. **EU/UK:** skip, or contact forms only.
- Accurate subject lines; no "Re:" or "Fwd:" on a first email.
- Never buy lists. Never send the same email to hundreds of people.

**Agencies get a different email:** use `marketing/LAUNCH_KIT.md` §7a as written (one link, one ask, no prices; the pack prices go only in the day-4 follow-up). If you want a personal first line, run a free check on the agency's own site and quote it exactly:

> I ran a free AI visibility check on {agency}.com: {competitor} came up in X of 10 ChatGPT and Perplexity answers, and {agency} in Y.

(The free check asks ChatGPT and Perplexity 5 questions each, so 10 answers in total; never write "X of 10 ChatGPT answers". The drafts in `/admin/prospects` for the agency segment already use this line, in the §7a shape, with the footer.) The free report the email offers is the agency's own trial on `/agencies` (one per agency, checked against their work email), so the agency starts it, not you. It's not a purchase, so it doesn't affect verified revenue.

## Launch posts

All posts are in `marketing/SOFT_LAUNCH.md` (Dec 23), `marketing/LAUNCH_KIT.md` (LinkedIn, X, Indie Hackers, Show HN, Reddit) and `marketing/PRODUCT_HUNT.md` (launch day). Short LinkedIn / X version:

> I asked ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews the questions buyers ask before choosing a {category} tool.
>
> {Competitor} came up in {X}% of answers. {Brand} came up in {Y}%.
>
> The reason usually isn't your website. It's the 5–10 "best of" lists, review pages and Reddit threads the AI reads first.
>
> I built a free check that shows who AI recommends instead of you, and which pages it's reading: whythem.dev (60 seconds, no sign-up).

Use real numbers from a real check only.

**Reddit:** only where self-promotion is allowed; the one list is in `marketing/LAUNCH_KIT.md` §10. Answer "how do I get mentioned by ChatGPT?" questions helpfully first, and mention the tool only if it's relevant.

## Week 4 (Jan 11–20): convert and collect

- The site sends its own tips to free-check users who ticked "send me tips". Follow up by hand only the people in `/admin` → **Hand follow-ups** (ticked the box, never got the automatic tips, didn't buy), then press **Mark sent**. Never email people who only asked for a copy of their result: no consent, and the privacy policy promises not to (`marketing/LAUNCH_KIT.md` §7c):
  - Use their teaser link and the exact numbers.
  - A genuine deadline offer before Jan 20 can be a Stripe promotion code; say the real end date, never a fake countdown.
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

Example, at starting prices: 30 checks a day at 4% conversion is about one sale a day; at a $49 Pro Report that's about $50 a day before costs. One agency 10-pack a week adds $399. The prices rise with sales, so revenue per sale grows as volume does.
