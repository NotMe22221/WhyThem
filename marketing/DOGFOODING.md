# Dogfooding: get WhyThem onto the pages AI reads

WhyThem tells customers that AI answers lean on third-party pages: "best X tools" lists, review sites and directories. WhyThem isn't on any of them yet. This is the plan to fix that, and to show the method working (or not) on our own site, in public.

Set expectations: list edits and a measurable change in AI answers rarely land within 1–3 weeks, so this is mostly for after the contest. The "WhyThem on WhyThem" posts are useful straight away because they're honest content, whatever the numbers say.

## 1. Run WhyThem on WhyThem (Dec 26, about $6)

1. From a shell with the production `DATABASE_URL` and **all** the engine and LLM keys loaded (never commit them), run a Pro report on our own domain:
   `NODE_ENV=production EMAIL=you@yourdomain.com npm run smoke -- whythem.dev pro`
   `NODE_ENV=production` matters: without it, any engine whose key is missing from your shell silently answers with **demo data**. `EMAIL` is where the "report ready" email goes (leave it out for no email; never a made-up address, it bounces). The report has no order, so it is **not revenue** (contest rule: no self-purchases). Its API cost (Pro budget about $6, hard stop $12) is logged in `cost_ledger` and counts against profit, which is correct.
2. **Check before posting anything.** The script ends with either "OK to publish" or "NOT SAFE TO PUBLISH" and the reasons (exit code 2). Post only after "OK": the printed JSON must show `"demo": false`, every engine with answers, and real competitors (not Northwind, Globex…). If it says not safe, load the missing keys and run it again; never post those numbers.
3. Keep the printed `/r/...` link private. Note the score, mention rate and the top 5 pages in "Where AI gets its information".
4. Post it (LinkedIn, X, Indie Hackers): "We ran WhyThem on WhyThem. Here's how invisible a 5-day-old tool is to AI." Use the real numbers, including a zero. Don't edit the result.
5. From day 7 (Jan 2), press the free re-run button on the report (Pro includes one) and post the before/after on Jan 4–5 as part of the second wave. **Report whatever the re-run shows, including no change.**

## 2. "Best AI visibility tools" lists to pitch (checked Dec 24 2026)

Ordered by fit. All of these load today; the date is the page's own "updated" date. Most are written by vendors who sell a competing tool, and vendors rarely add competitors, so expect a low hit rate there; the independent ones come first.

| # | Page | Publisher, updated | Why it fits | How to reach them |
|---|---|---|---|---|
| 1 | [How Much Does a GEO Audit Cost in 2026?](https://www.gtm8020.com/blog/geo-audit-cost) | GTM 80/20 (consultancy), Nov 22 2026 | Has an "Automated scan: $99–$499 one-time" tier with no product named. WhyThem is a one-time automated audit from $9. | Author profile `/experts/jimmy-pal`; `/book-a-call` on the site. No email on the page. |
| 2 | [The Best AI Visibility Tools in 2026: 10 Picks, From Free to Enterprise](https://www.accessibilitychecker.org/guides/best-ai-visibility-tools/) | accessibilitychecker.org (independent), Oct 27 2026 | Has a free/one-off section (HubSpot AEO Grader, Ahrefs checker). WhyThem's free check fits it. | Comment form on the page only; use it with the short pitch below. |
| 3 | [10 Best AI Visibility Tools in 2026](https://gauravtiwari.org/best-ai-visibility-tools/) | Gaurav Tiwari (independent blogger), Dec 13 2026 | Prices-and-engines comparison; every pick is a subscription. | Email in the author box on the page, or `/contact/`. |
| 4 | [Best Free AI Visibility Tools: What's Actually Free, Tier by Tier](https://resources.rework.com/tools/aeo-ai-visibility/best-free-ai-visibility-tools) | Rework (not an AI-visibility vendor), Dec 18 2026 | A list of free options, including one-off snapshots (Conductor, Scrunch). The free check belongs there. | rework.com/about/contact (no suggest-a-tool form). |
| 5 | [The 9 best AI visibility tools in 2026](https://zapier.com/blog/best-ai-visibility-tool/) | Zapier, Sep 14 2026 | High-authority list that AI engines cite often. Long shot. | No route on the page. Only pitch if you find the author's public contact. |
| 6 | [The 8 best AI visibility, GEO and AEO auditing tools for agencies](https://www.insites.com/the-8-best-ai-visibility-and-geo-auditing-tools-for-digital-marketing-agencies) | Insites (vendor of white-label audits), Nov 17 2026 | The only list about one-off audits for agencies, which is our agency offer. Insites competes with us. | Corrections address given on the page: support@insites.com. |
| 7 | [I Rated the 11 Best AI Visibility Tools on the Market](https://www.seo.com/ai/best-ai-visibility-tools/) | SEO.com (agency with its own tool), Oct 22 2026 | Widely cited. Long shot. | `/contact/` only. |
| 8 | [The 12 Best AI Visibility Tools for 2027](https://brand24.com/blog/ai-visibility-tools/) | Brand24 (vendor), Sep 4 2026 | Widely cited. Long shot. | help@brand24.com (listed on the page). |
| 9 | [Best GEO Tools for 2027: Free and Paid Audit and Monitoring Tools](https://pixis.ai/blog/best-geo-audit-tools-for-2026-free-and-paid-compared/) | Pixis (vendor), Sep 30 2026 | Covers free audit tools. Long shot. | No contact on the page. |
| 10 | [How to Check Your AEO and GEO Visibility for Free](https://guptadeepak.com/how-to-check-aeo-and-geo-visibility-for-free-2026/) | Deepak Gupta (founder of GrackerAI), Aug 19 2026 | A list of free web checkers. | No contact on the page; skip unless you find a public route. |

Checked and **not usable today**: trustmary.com and pepper.inc lists (404), cybernews.com, neilpatel.com, titan.email (blocked automated checks; open them in a browser before pitching), clearscope.io (Dec 2025, vendor, stale).

Use only the public contact route listed. Pitch each page once, follow up once after a week, and log it (below). The cold-email footer from `LAUNCH_KIT.md` §7 goes on every email.

## 3. Directories and review sites

Already listed in `SEARCH_SETUP.md` §5, in this order:
- **G2**: claim the free profile in the "AI Search Visibility Optimization Tools" category; after the first real buyers, ask each for a review (never offer a reward for a positive one).
- **AlternativeTo**: suggest WhyThem as an alternative on the Profound, Otterly.AI, Peec AI and HubSpot AI Search Grader pages.
- **SaaSHub**, **Capterra**, **Crunchbase**.
- Product Hunt (Dec 29) counts too: AI engines read PH pages.

## 4. The pitch

**To a list author** (email or contact form; fill every bracket from the page itself):

> **Subject:** A one-time option for "[article title]"
>
> Hi [first name],
>
> I read "[article title]" (updated [date]). [All N tools / Most of the tools] in it are monthly subscriptions, and a lot of readers only need a baseline before they commit to one.
>
> WhyThem is a free AI visibility checker with one-time reports behind it: it asks ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews a company's buyer questions, live and several times each, and shows who gets recommended instead, the pages the engines cite and a ranked fix plan. The free check needs no sign-up; full reports are paid once, from $9. Method: whythem.dev/methodology
>
> If it's useful for the next update, I'm happy to run a full report on any brand you choose so you can judge it yourself. No strings attached either way.
>
> [your name], WhyThem · https://www.whythem.dev
> [your postal address]
> Not relevant? Reply "unsubscribe" and I won't email you again.

**For GTM 80/20 (row 1)**, swap the second paragraph for: "Your automated-scan tier ($99–$499) doesn't name a product. WhyThem is a one-time automated scan below that range: a Snapshot with 30 buyer questions across 5 AI engines, and the Pro Report with a fix kit. Early-buyer prices started at $9 / $49 and rise with real sales; today's price is on whythem.dev/pricing."

**Short version for a comment form (row 2):** "One more for the free/one-off section: WhyThem (whythem.dev) runs a free check (about a minute) of who ChatGPT and Perplexity recommend instead of you, with paid one-time reports across 5 engines (early-buyer prices; today's on whythem.dev/pricing). Independent, no subscription. Disclosure: I built it."

Rules:
- Never pay for a placement, and don't offer affiliate commission in exchange for one. Any fee counts against profit and must be disclosed by the publisher anyway.
- A free report given to an author is a material connection: say so if they ask, and leave any disclosure to them.
- Say "Disclosure: I built it" in every public comment.
- Never claim llms.txt or schema markup improves AI visibility, and quote only the statistics in `LAUNCH_KIT.md`.

## 5. Log and measure

Keep this table in `marketing/private/dogfooding-log.csv` (git-ignored):

`page, contact_route, pitched_on, followed_up_on, reply, added (y/n), added_on`

What to look at:
- **Jan 4–5:** the re-run of the WhyThem-on-WhyThem report (section 1), whatever it shows.
- **Weekly:** how many of the 10 pages replied and added WhyThem; G2 and AlternativeTo profile status; Bing Webmaster Tools' AI Performance report.
- **Jan 20:** one honest "what moved and what didn't" note for the Indie Hackers post.
