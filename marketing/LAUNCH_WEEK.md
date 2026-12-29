# Launch weeks: Dec 24 → Jan 6

One page, one line per job. Details live elsewhere: Product Hunt in `PRODUCT_HUNT.md`, posts and emails in `LAUNCH_KIT.md`, list outreach in `DOGFOODING.md`. Times are Pacific.

**Every day (10 min, from Dec 24):** open `/admin` and note free checks, paid orders, revenue, costs, refunds and engine failures (see "What to measure"). Reply to every comment, DM and email the same day.

**Always:** never ask for upvotes; no purchases by you or anyone using your money; quote prices from /pricing on the day; every cold email carries your postal address and an unsubscribe line (`LAUNCH_KIT.md` §7).

| Day | Do |
|---|---|
| **Thu Dec 24** | Check `POSTAL_ADDRESS` is live: redeploy if needed, then look for it in the site footer and /legal/terms (it switches on the follow-up emails). Upvote and comment on a few Product Hunt launches you genuinely like (repeat daily until the 28th). Add `contact_name` and `contact_route` to the first 30 agencies in `marketing/private/agencies.csv`. |
| **Fri Dec 25** | Off. Only reply to anyone who wrote. |
| **Sat Dec 26** | **YouTube:** upload `videos/whythem-launch-film-evergreen-16x9.mp4` with `whythem-launch-film-evergreen.srt` (title and description in `SEARCH_SETUP.md` §5). **`/admin`: Create the public sample report** (about $6). **Dogfooding:** run the Pro report on whythem.dev (`DOGFOODING.md` §1). **Record your founder video** (`FOUNDER_VIDEO.md`: 40 s script + 15 s version, two takes of the HUNTED line) and join it to the 15 s product cut with the ffmpeg line there. |
| **Sun Dec 27** | **3–5 leaderboards live** (`/admin/leaderboards`, about $5 each); check /ai-leaderboard shows them. **Fill in the Product Hunt draft** from `PRODUCT_HUNT.md`: tagline, description, gallery `assets/ph/01…06@2x.png` in order (no prices in them, so nothing to re-capture), thumbnail `assets/ph/thumbnail-240.gif`, video link, first comment saved in a note. If no leaderboard is live, delete that line from the first comment. |
| **Mon Dec 28** | Run one free check on the live site (engines answering?). Message the 10–20 people you lined up: "launching tomorrow, I'd love your feedback". Post "We ran WhyThem on WhyThem" with the real numbers (`DOGFOODING.md` §1). Agency outreach: first 10 emails (`LAUNCH_KIT.md` §7a). Check /pricing tonight and put the real Pro price in the first comment. |
| **Tue Dec 29** | **Product Hunt launch, 12:01 AM.** First comment straight away. 6–8 AM: LinkedIn and X ("We're live on Product Hunt today, I'd love your feedback") with your `founder-plus-cut15-1x1.mp4` (or `whythem-cut30-evergreen-1x1-captioned.mp4`), the PH link in the first comment. The HUNTED line in it (25% off any order with code HUNTED) is true only until Fri Jan 1, 12am PT. Prices: never quote one without checking /pricing (early-buyer prices rise with real sales); a free check plus an email holds today's price for 48 hours. Reply to every comment within about 30 minutes, all day. Midday: one "what I learned this morning" comment. Evening: thank-you post with real numbers only. |
| **Wed Dec 30** | Reply to late PH comments. List what confused people and fix it on the site (tell Claude). Agency outreach: 10 emails. Pitch lists 1–4 in `DOGFOODING.md` §2. |
| **Thu Dec 31** | Day-4 follow-ups to the Dec 28 agency batch (one only). Post the agency video `whythem-agency-4x5.mp4` on LinkedIn (caption in `CONTENT_PACK.md`). |
| **Fri Jan 1** | Off. Replies only. |
| **Sat Jan 2** | **Dogfooding re-run:** press the free re-run on the whythem.dev report. Claim/finish G2, AlternativeTo and SaaSHub profiles (`SEARCH_SETUP.md` §5). Pitch lists 5–8. |
| **Sun Jan 3** | Write the Jan 4 post and the second-wave email from real numbers. Paste the next 15 domains into `/admin/prospects` so drafts are ready. |
| **Mon Jan 4** | **Second wave:** LinkedIn "Launched last week, here's what I learned" with real numbers and `whythem-cut30-evergreen-1x1-captioned.mp4` (or your founder take *without* the HUNTED line: the deal has ended); X version. Hand follow-up email only to the people in `/admin` → **Hand follow-ups** (ticked "send me tips", never got the automatic ones), then **Mark sent** (`LAUNCH_KIT.md` §7c). Never to people who only asked for a copy of their result. **Daily outreach restarts: 15 a day** (`docs/LAUNCH_PLAN.md`). Follow up the Dec 30 lists once. |
| **Tue Jan 5** | Post the WhyThem-on-WhyThem before/after, whatever it shows. 15 outreach emails; day-4 follow-ups. One data post from a leaderboard (`CONTENT_PACK.md` §3). |
| **Wed Jan 6** | 15 outreach emails; follow-ups. Review the two weeks (below) and pick next week's two best channels. Next: Peerlist, data pitches, Show HN on Sun Jan 10 (`LAUNCH_KIT.md` §10). |

## What to measure (write it down every evening)

| Number | Where | Why |
|---|---|---|
| Free checks run | `/admin` funnel | Top of the funnel; spikes show which post or channel worked |
| Paid orders and revenue, by product | `/admin` | The contest score. Only real customers count |
| Free check → paid (%) | `/admin` (`teaser_started` vs `order_paid`) | Target 3–5% |
| API cost per day, and per free check | `/admin` costs | Profit = revenue − costs; free checks should cost cents |
| Current prices (Snapshot / Pro / DFY) | /pricing | They rise $30 per 10 sales; update posts when they move |
| Outreach sent / replies / trials / packs | `/admin/prospects` statuses | Target 5–10% replies; agency trial → pack is the money step |
| Product Hunt comments and visits from PH | Product Hunt, `/admin` | Comments to answer; visits that turn into checks |
| Refunds and engine failures | `/admin` | Fix failures the same day; aim for zero refunds |

On Jan 6, compare channels by **paid orders**, not likes or upvotes, and spend the next week on the top two.
