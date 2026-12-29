# Send kit: launch day to Jan 20

One page to work through. Everything here is honest by construction: real numbers only, no invented urgency, no vote asking, and every bulk email goes only to people whose opt-in covers it. Facts and approved statistics: `LAUNCH_KIT.md` → "Product facts". Unit economics: `MARGINS.md`. Those margins are **estimates** (assumed token counts, no real paid report yet): at the estimated cost every product keeps ≥ 61% on the sale with any single code, but a discounted $9 Snapshot carrying its share of free checks keeps only 14–19%, and the friend-referral path 7%. Watch `/admin` → "Margins" (a red banner appears if real costs run above the estimate) and re-check after the first 10 paid reports.

Times are Pacific (PT). HUNTED ends **Friday Jan 1, 12:00am PT** (so it works through Thursday Dec 31).

---

## a) Product Hunt (today, Tue Dec 29)

### 10-minute pre-flight (do it now, on the live site, in a private window)

1. **Vercel → Project → Settings → Environment Variables (Production):** set `PRODUCT_HUNT_URL` to your launch page (`https://www.producthunt.com/products/…`), then **Deployments → ⋯ → Redeploy**. (Env changes only apply after a redeploy.)
2. **Create HUNTED:** https://www.whythem.dev/admin → "Hidden promo codes" (https://www.whythem.dev/admin/promos) → **Create / check codes in Stripe**. The result must say `HUNTED: created (25% off, max 100 uses, expires 2027-01-01 08:00 UTC)` (or "already exists") and "Checkout test: promotion codes ARE accepted". If it says NOT accepted, buyers can't type codes: fix that in Stripe before posting anything about the deal.
3. https://www.whythem.dev → the Product Hunt bar shows at the top (only after step 1), the page loads fast, no errors.
4. https://www.whythem.dev/pricing?ref=producthunt → the HUNTED deal is shown (only after step 2; it's read from Stripe and cached a few minutes, so reload after 5 minutes if not).
5. https://www.whythem.dev/pricing#licenses → the report-credit licenses section is there (if it isn't live yet, remove the licenses line from the email and posts below).
6. Click **Get the Pro Report** → fill the form → **Stripe Checkout opens** with the right price and "Add promotion code". Type HUNTED → 25% comes off. Close the tab (don't pay with your own card: self-purchases don't count and cost fees).
7. Run a **free check** on a real site you know (not whythem.dev) → it finishes in about a minute with ChatGPT and Perplexity answers. If an engine shows no answers, check `/admin` → "Engine health" before you post.
8. https://www.whythem.dev/sample → loads, every engine has data.
9. `/admin` → "Margins" and "Money back" panels show (both empty is fine on day one).
10. Send yourself the launch email test: `/admin/broadcast` → **Send test to …** (section b). Read it on your phone. If the page shows a red "RESEND_API_KEY is not set" box, nothing can be delivered: set the key in Vercel and redeploy first.

### The rest of launch day

| When (PT) | Do |
|---|---|
| Now | Pre-flight above. Post the first comment on Product Hunt if it isn't up (paste sheet: `PRODUCT_HUNT.md`). |
| Every 30–60 min, all day | **Reply to every Product Hunt comment** within the hour, with substance (what it does, what it doesn't, a real number from a check). This matters more than anything else today. |
| 7–9am | LinkedIn post (section d) with `whythem-launch-film-evergreen-16x9.mp4`. Then message the 10–20 people you lined up: "We're live on Product Hunt, I'd love your honest feedback" plus the link. Never "please upvote". |
| 9–10am | X thread (section d). |
| 10am–12pm | 10 agency emails from `/admin/prospects` (section c). |
| 12–1pm | Reddit, only where self-promotion is allowed (section d). |
| 1–4pm | Comments. Run free checks for anyone who asks in the comments ("I ran yours: you came up in 2 of 10 answers") — measured numbers only. |
| 4–6pm | 10 more agency emails. Reels/Shorts/TikTok with `whythem-cut30-evergreen-9x16-captioned.mp4`. |
| Evening | Final round of replies. Note today's scoreboard (section e). |

### What NOT to do

- **Don't ask for upvotes** anywhere (DMs, email, posts, Slack groups). Product Hunt's rules forbid it and it can get the launch hidden. Ask for feedback; link the page.
- **No fake or borrowed accounts**, no vote-exchange groups, no paid votes. Product Hunt detects and bans them.
- No "only X left" unless it's the real slot line the site shows; no "ends tonight" for HUNTED (it ends Friday Jan 1, 12am PT).
- Don't buy your own reports to move the price ladder. Self-purchases aren't revenue for the ranking, cost fees and would raise prices for real buyers.
- Don't email anyone in bulk who didn't opt in (section b).

---

## b) Email to your list

### Read this first: who you may email

The opt-in boxes promised specific emails. Free check: "two short follow-up emails with tips on my results and the current price". Checkout: "a link to my saved checkout, plus one reminder". The privacy page (`/legal/privacy`) says the same. **A launch announcement isn't covered**, so the people already on the list should not get it (they still get the tips emails they asked for, automatically, and those mention the current price). Emailing them anyway breaks a written promise (FTC deceptive-practice risk in the US, consent rules in the EU/UK/Canada) and invites spam complaints on launch week.

> **Update Dec 29:** the opt-in wording on every form (free check, result-page email box, checkout) and the privacy page now covers occasional product news and price changes. It went live before **19:30 UTC Dec 29**, which is now the built-in default for `BROADCAST_CONSENT_SINCE` (both forms are the default for `BROADCAST_CONSENT_FORMS`), so you don't need to set either in Vercel. Everyone who opts in from then on can get the launch email; people who opted in earlier only ever get what their box promised. The price-rise email follows the same rule.

That's why `/admin/broadcast` refuses to send until you set **both `BROADCAST_CONSENT_FORMS` and `BROADCAST_CONSENT_SINCE`**. Coverage is decided per opt-in: a person counts only if they ticked the box **on a listed form, on or after** that time. A later tick on a form you didn't list (say, the unchanged checkout box) never pulls in their older free-check consent. To build a list you *can* email:

1. Change the opt-in wording to, for example: *"Also send me two short tips emails about my results, and occasional WhyThem news (a few times a year). Unsubscribe in one click."* and add the same to the privacy page's "Follow-up emails" paragraph. **All four files in the same deploy:** `components/TeaserForm.tsx` and `components/ResultEmailCapture.tsx` (form `free_check`), `components/CheckoutFlow.tsx` (form `checkout`: it also covers paid reports), `app/legal/privacy/page.tsx`. If one is left out (or a later edit reverts it), don't list its form.
2. Deploy. Note the time the deploy went live (UTC).
3. Vercel → set `BROADCAST_CONSENT_FORMS` to the forms whose wording you changed (`free_check,checkout` if all of them) and `BROADCAST_CONSENT_SINCE` to that time, e.g. `2026-12-29T22:00:00Z` → Redeploy.
4. Everyone who ticks a listed box from then on is in the broadcast audience. With launch traffic, that list grows all week.

Never set `BROADCAST_CONSENT_SINCE` earlier than the wording change to include older sign-ups, and never list a form whose wording wasn't changed. If a form's wording is ever changed back, remove it from `BROADCAST_CONSENT_FORMS` the same day. (Sturdier, for later: store a consent version on each opt-in row and filter by it instead of by time.)

`RESEND_API_KEY` must be set: without it emails are only logged, so the page refuses to send (locally you can test with `BROADCAST_LOG_ONLY=1`).

### How to use /admin/broadcast

1. https://www.whythem.dev/admin/broadcast. The top shows: opted in (deduped), **covered** (opted in on a listed form since `BROADCAST_CONSENT_SINCE`), sent, still to send. People are merged by mailbox, unsubscribes and whythem.dev/test/diagnostic addresses are left out, agency client reports never included.
2. Edit subject/body if you like. `{{ph}}`, `{{deal}}`, `{{prices}}`, `{{licenses}}`, `{{check}}`, `{{sign}}` are filled at send time, so prices are live, the Product Hunt line appears only if `PRODUCT_HUNT_URL` is set, and the HUNTED line disappears by itself once the code stops working.
3. **Send test to (ADMIN_EMAIL)** (set `ADMIN_EMAIL` in Vercel if the button says so). Check it on your phone: links, prices, the unsubscribe link and postal address at the bottom.
4. Type **SEND**, click **Send to N people**. It sends up to 150 per click (one every ~0.55 s, inside Resend's rate limit and Vercel's 5-minute limit). If people remain, type SEND and click again. A double click, a retry, or two tabs never email anyone twice (one claim per person per campaign key, also passed to Resend as its idempotency key). If Resend definitely refuses an email, it's retried on the next click; if its answer was lost (network error), the person is counted as "unsure" and **not** retried, because they may already have it: check Resend → Emails for those. Anyone who got another WhyThem email in the last 24 hours waits for the one-a-day gap; click again tomorrow.
5. Once the first batch goes out, the text is locked for that campaign key. For a different email (e.g. Jan 5), use a new key like `jan5-wave`.

### The email (prefilled)

**Subject:** WhyThem is live: see which companies AI recommends instead of you

> Hi,
>
> WhyThem shows you which companies ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews recommend when your buyers ask, which pages those answers lean on, and what to fix first. (It's independent and not affiliated with any of them.)
>
> We launched on Product Hunt today. If you try it, we'd really value an honest comment there: [PRODUCT_HUNT_URL]
>
> Launch deal: code HUNTED takes 25% off any order until Friday, January 1, 12:00am PT (so through Thursday, December 31) (enter it on the payment page). The code has 100 uses in total.
>
> Prices start low and only go up as real orders come in: the Pro Report and done-for-you rise $30 after every 10 paid sales (never above $500); the Snapshot rises with its own sales and always stays at least $30 below the Pro Report. Right now the Snapshot is $9 (N left at $9, then $19) and the Pro Report is $49 (N left at $49, then $79). One-time payments, no subscription, 7-day money-back guarantee on reports.
>
> Need reports for several sites or clients? Report-credit licenses are one payment for a bundle of report credits, no subscription: https://www.whythem.dev/pricing#licenses
>
> Not sure yet? The free check takes about a minute and needs no card: https://www.whythem.dev/?utm_source=email&…
>
> Thanks for trying WhyThem early. Questions or feedback? Just reply, I read every one.
>
> [your name]
>
> --
> You're getting this because you asked for follow-ups or bought a report on whythem.dev.
> Unsubscribe in one click: [personal link]
> [POSTAL_ADDRESS]

### When to send

- **Not today to the existing list** (see above). If the wording change is live today, send a first batch on **Thu Dec 31, 8–9am PT** to whoever is covered by then (the deal line is still true that morning).
- **Main send: Tue Jan 5, 6–7am PT (9–10am ET)**, campaign key `jan5-wave`, when B2B buyers are back. The deal line will have disappeared by itself; consider a subject like "Which companies does AI recommend in your category?".

---

## c) Agency outreach (personal 1:1 emails, never bulk)

Use the existing kit: `/admin/prospects` → add the agency's domain → **run a quick check** (a free check on the agency's own site or a client of theirs you can name from their public case studies) → the draft uses the measured numbers ("came up in X of Y answers", who came up instead). Send from your own inbox, one at a time, edited by hand. Offer: the free white-label trial report at https://www.whythem.dev/agencies, packs ($129 for 3, $399 for 10, $999 for 25 Snapshot + 5 Pro; credits never expire; 30% referral commission), or a report-credit license for their own clients.

**CAN-SPAM basics (applies to B2B too):** your real name and company in From, an accurate subject (no "Re:"), your **postal address** (same as `POSTAL_ADDRESS`), a clear way to opt out, honoured the same day (set the prospect to skip in `/admin/prospects`). Canada: only addresses they published themselves, relevant to their role. EU/UK and AU/NZ: contact forms or published role addresses only (`LAUNCH_KIT.md` §7). Every email ends with:

> [Your name], WhyThem · https://www.whythem.dev
> [your postal address]
> Not relevant? Reply "unsubscribe" and I won't email you again.

### Email 1: the measured hook (agency's own site)

> **Subject:** [Agency] in AI answers about [their service]: [X] of [Y]
>
> Hi [first name],
>
> I asked ChatGPT and Perplexity [Y] questions a client would ask when looking for [their service, e.g. "a B2B SEO agency in Austin"]. [Agency] came up in [X] of [Y] answers; [competitor] came up in [Z]. Your result, with every answer: [result link]
>
> WhyThem turns that into a full audit under your logo (5 AI engines plus live web answers, the pages AI reads, a ranked fix plan) that you can sell to clients. Your first white-label report is free: whythem.dev/agencies
>
> [footer]

### Email 2: for a client they're pitching

> **Subject:** An AI visibility audit for your next pitch, under [Agency]'s logo
>
> Hi [first name],
>
> Clients are starting to ask why ChatGPT recommends their competitors. (66% of agencies report more client demand for AI search services: AgencyAnalytics 2026 benchmarks.)
>
> WhyThem gives you a one-off audit to answer that in a pitch: who five AI engines recommend instead of the prospect, the pages they read, and the fixes, under your logo. No monthly seat. Packs from $129 for 3 reports; the first one is free on a prospect you're pitching: whythem.dev/agencies
>
> [footer]

### Email 3: follow-up (day 4, the only one)

> **Subject:** Re: [original subject]   ← only as a reply in the same thread
>
> Hi [first name], one more note and I'll leave it. If you run audits for several clients, there's also a report-credit license: one payment, a bundle of report credits, no subscription (whythem.dev/pricing#licenses). Or packs: $399 for 10 white-label reports ($39.90 each), credits never expire, 30% commission on anything your clients buy through your link. The free first report still stands: whythem.dev/agencies.
>
> [footer]

### LinkedIn DM 1 (connection note, under 300 characters)

> Hi [first name], I built WhyThem: it shows who ChatGPT, Gemini & co. recommend instead of a brand, under an agency's logo. Ran a quick check on [Agency]: [X] of [Y] answers. Happy to share it if useful.

### LinkedIn DM 2 (after they accept)

> Thanks for connecting. Here's the check I mentioned: [result link]. If clients ask you about AI search, the full white-label report is free to try on one prospect: whythem.dev/agencies. No pressure either way, and I'd value your honest take on what an agency would need from it.

Attach `whythem-agency-4x5.mp4` to LinkedIn posts aimed at agencies (it quotes only the fixed pack prices).

### 20 a day

- **Morning (10):** 5 new prospects into `/admin/prospects` with quick checks, 5 first emails from yesterday's checks. **Afternoon (10):** 5 more first emails, day-4 follow-ups due today, 3–5 LinkedIn connection notes.
- Each quick check costs about $0.12; 20 a day is about $2.40, already counted as acquisition in `MARGINS.md`.
- Log replies; mark opt-outs as skip immediately. Never import a list into a mass-mailer.

---

## d) Social

All claims are price-agnostic and point to the live pricing page (prices move with real sales, and these posts stay up).

### LinkedIn (attach `marketing/videos/whythem-launch-film-evergreen-16x9.mp4`)

> When your buyers ask ChatGPT who to choose, who does it name?
>
> I built WhyThem to answer that. It asks the questions your buyers ask on ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews, live and several times each, then shows who gets recommended instead of you, which pages those answers lean on, and what to fix first.
>
> Why it matters: 51% of B2B software buyers now start their research in an AI chatbot more often than in Google (G2, 2026, link in comments).
>
> The free check takes about a minute: whythem.dev
> Full reports are a one-time payment at early-buyer prices, live at whythem.dev/pricing. The Pro Report goes up $30 after every 10 real sales (the Snapshot follows its own sales and stays at least $30 below the Pro), so early buyers pay least.
>
> We launched on Product Hunt today, and honest feedback there helps a lot: [PH link]
>
> (Independent tool, not affiliated with any AI company.)

First comment: the G2 source link (https://company.g2.com/news/g2-research-the-answer-economy). Today only, add: "Launch code HUNTED: 25% off any order until Fri Jan 1, 12am PT."

### X thread (5 posts; attach `whythem-cut15-1x1-captioned.mp4` to post 1, or `whythem-launch-film-evergreen-16x9.mp4`)

1. Ask ChatGPT who to hire for what you sell. Are you in the answer? I built WhyThem to find out, live, across ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews. Launching on Product Hunt today 🧵
2. Asked the same question, AI tools gave the same list of brands less than 1% of the time (SparkToro & Gumshoe, Jan 2026). So we ask several times and report a mention rate with a range, not a made-up "rank".
3. The useful part is *why*: which pages the engines read before recommending someone else. Usually third-party lists and review sites, not your homepage. The report lists them by name.
4. Free check: 5 buyer questions, about a minute, no card → whythem.dev. Full reports are one-time, at early-buyer prices live at whythem.dev/pricing: the Pro Report rises $30 after every 10 real sales.
5. Feedback welcome on Product Hunt: [PH link]. Today until Fri Jan 1, 12am PT, code HUNTED takes 25% off any order.

### Reels / Shorts / TikTok

`marketing/videos/whythem-cut30-evergreen-9x16-captioned.mp4`. Caption: "Who does AI recommend when your buyers ask? Free check at whythem.dev". YouTube (and the Product Hunt video field): `whythem-launch-film-evergreen-16x9.mp4` with `whythem-launch-film-evergreen.srt`.

### Reddit (rule check first, every time)

Before posting in any subreddit: read the sidebar and pinned rules **today**; post only where self-promotion is explicitly allowed (or in the designated weekly thread); use your real account; disclose "I built this"; don't post the same text in several subs on the same day; stay to answer comments. Allowed per `LAUNCH_KIT.md` §10: r/SideProject, r/EntrepreneurRideAlong (with a story), r/indiehackers (Self Promotion flair), r/startups (share-your-startup thread only), r/Entrepreneur (Feedback Friday only). In r/SEO, r/marketing, r/SaaS, r/digital_marketing: **no product posts**; answer "how do I show up in ChatGPT?" questions helpfully and mention WhyThem only if someone asks.

Post (r/SideProject):

> **I built a tool that shows who ChatGPT recommends instead of you (and why)**
>
> I kept seeing founders ask "why does ChatGPT recommend my competitor?". So I built WhyThem: it asks the questions buyers ask on ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews, several times each, and shows who gets named, which pages those answers cite, and a ranked fix list.
>
> What I learned building it: answers vary a lot between runs, so a single "rank" is meaningless; we report how often you're mentioned, with a range. And the pages AI leans on are mostly third-party lists and reviews.
>
> Free check (about a minute, no sign-up): whythem.dev. Paid reports are one-time. I'd love blunt feedback on what's confusing.

No video on Reddit unless the sub allows it; if so, `whythem-cut30-evergreen-16x9.mp4`.

---

## e) Dec 30 → Jan 20: the revenue plan

### Daily scoreboard (2 minutes, every evening)

Copy into a note. Numbers from `/admin` (live orders only; "Funnel events" for free checks) and your hosting analytics for visits (Vercel → Analytics, if enabled; it isn't installed in the app, so enable Web Analytics in the Vercel dashboard or use Search Console).

| Date | Visits | Free checks | Paid orders | Revenue kept | Profit (/admin "Verified profit") | AI spend to date / recouped? | Agency emails sent / replies |
|---|---|---|---|---|---|---|---|

If "Margins" shows any red order, read why before doing anything else that day.

### Day by day

| Day | Focus |
|---|---|
| **Wed Dec 30** | Reply to every PH comment from overnight. Post a short "what we learned on launch day" with real numbers (checks run, what surprised you). 20 agency emails. Run free checks for commenters who asked. |
| **Thu Dec 31** | Last full day of HUNTED: one honest reminder post ("HUNTED ends tonight at midnight PT") on LinkedIn/X. If the wording change is live, first broadcast batch 8–9am PT. 10 agency emails. |
| **Fri Jan 1** | Holiday: no outreach. Check `/admin` margins and engine health. Fix anything that confused buyers. |
| **Sat Jan 2 – Sun Jan 3** | Prepare the second wave: pick 3 categories, publish 1–2 AI leaderboards (`/admin/leaderboards`) for data posts. Line up 60 agency prospects with quick checks. |
| **Mon Jan 4** | 20 agency emails (people are back). LinkedIn: a leaderboard post ("Who AI recommends for [category]") with the 1:1 cut. |
| **Tue Jan 5 — second wave** | 6–7am PT broadcast (`jan5-wave`) to everyone covered. LinkedIn + X post with fresh numbers. 20 agency emails. Reply to every response same day. |
| **Wed Jan 6 – Fri Jan 8** | 20 agency emails/day + day-4 follow-ups. One post a day, rotating videos. Hand follow-ups from `/admin` → "Hand follow-ups" (only the people listed there). |
| **Mon Jan 11 – Fri Jan 15** | Keep 20/day. Re-engage free-check leads only through the emails they opted into (the automatic tips and price-rise notices; `/admin` shows them). Ask happy buyers for a one-line quote and permission to use it (real quotes only). Post one customer result (with permission) or one leaderboard. |
| **Mon Jan 18 – Wed Jan 20** | Last push: follow up every warm agency thread, final LinkedIn post with honest numbers. On Jan 20, export for judges (`/admin/export`) and check "Money back" shows recouped. |

Cadence rules: one email a day per person at most (the system enforces it for automatic emails and the broadcast), one follow-up per cold prospect, no reposting the same text in the same place.
