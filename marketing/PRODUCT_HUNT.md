# Product Hunt: paste sheet

Launch: **Tuesday December 29, 2026, 12:01 AM Pacific** (scheduled).
- Holiday week means fewer competing launches, so it's easier to place well.
- It also means fewer buyers at work. That's why the plan below adds a second wave on **Mon Jan 4 – Tue Jan 5**, when people are back.
- Early-buyer pricing makes launch day matter: the Pro Report starts at $49 and goes up $30 after every 10 real sales, so the first buyers get the best price.

Every file below is in `marketing/assets/` or `marketing/videos/`.

## Before launch (Dec 23 → Dec 28)

- [x] **Launch scheduled** for Tue Dec 29, 12:01 AM PT.
- [ ] Be a normal member until then: upvote and comment on a few launches you genuinely like each day.
- [ ] **By Dec 26 — YouTube:** upload `videos/whythem-launch-film-evergreen-16x9.mp4` (1920×1080, about 65 s; public or unlisted) with captions from `videos/whythem-launch-film-evergreen.srt`. Paste the link into Product Hunt's video field. It never shows a price amount (prices move with real sales): the price beat is the early-buyer ladder, "+$30 every 10 sales", so it never goes stale.
- [ ] **By Dec 27 — your own founder video:** record it from `FOUNDER_VIDEO.md` (script, shot list, and the ffmpeg line that joins it to the 15-second product cut).
- [ ] **By Dec 26 — new sample report:** `/admin` → "Create the public sample report" (about $6). The current sample was run while two engines were down.
- [ ] **By Dec 27 — 3–5 AI leaderboards published** (`/admin/leaderboards`, about $5 each), so the first comment can link real data. If none are published, delete the leaderboard line from the first comment.
- [ ] **By Dec 27 — fill in the draft** on Product Hunt from the form below: tagline, description, the 6 gallery images in order, video link, and paste the first comment into a note so it's ready.
- [ ] **Dec 28 — run one free check** on the live site. It confirms the engines are answering.
- [ ] **Line up 10–20 people** who'll genuinely want to see it (friends, founders, past colleagues). On **Dec 28**, message them: "launching tomorrow, I'd love your feedback". **Don't ask them for upvotes.**

## The submission form

| Field | Paste this |
|---|---|
| **Product name** | WhyThem |
| **Website** | https://www.whythem.dev |
| **Tagline** (max 60) | See who AI recommends instead of you |
| *Alternative taglines* | See who ChatGPT, Gemini and Claude recommend instead of you · Find out why AI recommends your competitors |
| **Topics** | SEO · Marketing · Artificial Intelligence (add Analytics if a fourth is allowed) |
| **Pricing** | Free options (free check; paid one-time reports) |
| **Thumbnail** | `ph/thumbnail-240.gif` (the W? mark, animated, 18 KB). Plain alternative: `ph/thumbnail-240.png` |
| **Makers** | You |
| **Launch date** | Tue Dec 29, 12:01 AM PT |

**Description** (max 500; this is 498). It leads with the free tool: Product Hunt's featuring guidelines say they don't feature "reports" or "services", so the free checker is the product and the paid reports come second.

> WhyThem is a free AI visibility checker. Enter your website and in about a minute see who ChatGPT and Perplexity recommend instead of you, no sign-up. The full version asks ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews your buyers' questions, live and up to 3 times each, measures how often each brand is mentioned, maps the pages AI cites and ranks fixes by evidence. One-time payment; early-buyer prices start low and rise with real sales; live price on /pricing; no subscription.

**Gallery** (upload in this order; all in `marketing/assets/ph/`, 1270×760, with a 2× version `…@2x.png` at 2540×1520: upload the 2× ones). Every screen is the current UI with example data and a visible "Example data" label, and none shows a price amount, since prices move with real sales. Re-make them with `cd marketing/assets/ph && node make-gallery.cjs` (instructions at the top of the file).

1. `01-see-who-ai-recommends@2x.png`: **See who AI recommends instead of you.** The free check's result, "you" outlined.
2. `02-every-number-links@2x.png`: **Every number links to the raw answer.** A number in the report, and the filtered AI answers behind it.
3. `03-start-here-this-week@2x.png`: **Start here this week.** The ranked fix plan's first three things to do.
4. `04-before-after-rerun@2x.png`: **Re-run it: before → after.** The re-run comparison, honest about normal variation.
5. `05-early-buyer-price-ladder@2x.png`: **Early buyers pay less.** The early-buyer ladder diagram from the launch film (+$30 every 10 sales, per product; no amounts) with "Live price: whythem.dev/pricing".
6. `06-white-label-for-agencies@2x.png`: **White-label reports for agencies.** The sample white-label report (fictional agency).

(The older `marketing/assets/01-home.png` … `06-raw-answers.png` show the previous UI; don't use them.)

**Video:** the YouTube link to `videos/whythem-launch-film-evergreen-16x9.mp4` (about 67 s, voiceover, captions). Its price line is "Early buyers pay less. The price goes up every ten sales… so start with a free check today." over the ladder shape: no price amount on screen, so it stays true whatever the price is that day. Shorter cuts for social: `videos/whythem-cut30-evergreen-*` (about 34 s) and `videos/whythem-cut15-*` (about 17 s), each 16:9, 9:16 and 1:1 with captions.

**The price-ladder line** (description, replies, posts): "Early-buyer pricing: each product starts low and its price goes up $30 after every 10 of its own real paid sales (the Snapshot always stays at least $30 below the Pro Report). The price you see is the price you pay, and a free check plus your email holds it for 48 hours." Quote today's amount only after checking /pricing.

## First comment (post it the moment the launch goes live)

Edit this into your own voice. People will reply to you, so it has to sound like you.

> Hi Product Hunt! I'm [name].
>
> I kept seeing founders paste a single ChatGPT screenshot and either panic or celebrate. But one answer tells you almost nothing: in a SparkToro & Gumshoe study, AI tools gave the same list of brands less than 1% of the time.
>
> So I built WhyThem, a free checker: paste your site and in about a minute it shows who ChatGPT and Perplexity recommend instead of you. No sign-up.
>
> The full version asks the questions your buyers ask, live and several times each, across ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews. It reports how *often* you're mentioned, with confidence ranges instead of a fake "rank". It shows which third-party pages the engines read before recommending your competitors. And the fix plan is ranked by published evidence, not by what's easiest to sell.
>
> - Paid reports are one-time: no monthly subscription. Every number links to the raw AI answer behind it.
> - It's independent: not affiliated with any AI provider.
> - Early-buyer pricing: the Pro Report is [today's price from whythem.dev/pricing, e.g. $49] right now and goes up $30 after every 10 real Pro sales. Run the free check and add your email, and that price is held for 48 hours.
> - Launch deal for Product Hunt: **25% off with code HUNTED until Fri Jan 1, 12am PT**. It works on any order (Snapshot, Pro Report or done-for-you), for the first 100 uses; Stripe stops accepting it at the deadline.
>   [Before posting, open whythem.dev?ref=producthunt and check the bar shows the deal. If it doesn't, Stripe isn't accepting the code yet: leave this line out until it does.]
> - [Only if published:] Free public leaderboards of who AI recommends per category: whythem.dev/ai-leaderboard
>
> I'd love your feedback, especially on whether the buyer questions it writes match how *your* customers actually search. Ask me anything about the method.
>
> (Study link: https://searchengineland.com/ai-recommendation-lists-rarely-repeat-study-468076)

## Launch day plan (times in Pacific)

| Time | Do |
|---|---|
| **12:01 AM** | Launch goes live. Post the first comment straight away. |
| **6–8 AM** | Post on LinkedIn and X: "We're live on Product Hunt today. I'd love your feedback." Use `videos/whythem-cut30-evergreen-1x1-captioned.mp4`, with the Product Hunt link in the first comment, not the post. Message the people you lined up, one by one, with the same wording. |
| **All day** | Reply to every comment within about 30 minutes. Be specific and honest; say "good point, adding it" when it's true. |
| **Midday** | A short update comment: one thing you learned from the morning's feedback. |
| **Evening** | Thank-you post on LinkedIn with real numbers (free checks run, feedback themes). Never invent numbers. |
| **Wed Dec 30** | Reply to late comments. Note what people asked about; fix anything confusing on the site (tell Claude). |
| **Mon Jan 4 – Tue Jan 5** | **Second wave, for people back at work:** LinkedIn post "Launched last week, here's what I learned" with real numbers and `whythem-cut30-evergreen-1x1-captioned.mp4`; hand follow-up email only to the `/admin` → **Hand follow-ups** list (`LAUNCH_KIT.md` §7c); restart daily outreach. |

## Launch day rules

- **Never ask for upvotes**, anywhere: not in posts, DMs, emails or the first comment. Product Hunt removes launches for it. "We're live on Product Hunt, I'd love your feedback" is fine.
- Don't buy upvotes or join upvote-swap groups. They get detected, and the launch gets buried.
- Reply to every comment, all day. Comment activity is what keeps a launch visible.
- Product Hunt's featuring guidelines exclude "reports" and "services". Present WhyThem as a tool: in the description, gallery and comments lead with the free checker, the method and the free leaderboards. Mention paid reports only when asked, and keep done-for-you out of the gallery and the first comment.
- Contest rule: no purchases by you or friends using your money. Real customers only.
