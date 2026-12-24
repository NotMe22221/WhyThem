# Done-for-you playbook (from $199, early-buyer pricing)

The price follows slot pricing like the reports: from $199, up $30 after every 10 real sales (max $500), and always at least $100 more than the Pro Report.

The promise on the site: **within 7 days of payment, or a full refund.**
- The full Pro Report
- A comparison page and FAQ page, ready to publish
- Personalised pitches to the editors of the top 5 pages AI cites, with one follow-up
- A recorded walkthrough
- The free re-run (day 7–60)

Capacity: we say "up to 5 a week". Stop selling (hide the section on `/pricing`) if you can't deliver.

**Hackmas note:** confirm with the organizers that done-for-you counts as a product sale, not "client work". If it doesn't count, hide the tier.

---

## Day 0: order arrives (about 10 min)

1. You get an admin email: "New done-for-you order". The order appears under **Done-for-you orders** at the top of `/admin`. Set it to **in progress**.
2. The Pro Report builds automatically, in about 10 minutes. Open it from the admin table.
3. Email the customer, from your own inbox, replying to their receipt email:

> Subject: Your done-for-you AI visibility work: next steps
>
> Hi [name],
>
> Thanks for choosing done-for-you. Your Pro Report is ready: [report link]
>
> Here's what happens next. Everything is delivered by **[date + 7 days]**:
> 1. Your comparison page and FAQ, written and ready to publish (I'll send them as a Google Doc).
> 2. Pitches to the editors of the 5 pages AI relies on most in your category. I'll send them from my address and copy you in.
> 3. A short walkthrough video of your results.
>
> Two quick questions so the pages are accurate:
> - Anything about your product or pricing that's changed recently or isn't on your site?
> - Which competitor do you most want to be compared against?
>
> [your name]

## Day 1–3: the pages (about 2 h)

1. Start from the report's **Fix kit**: the FAQ, comparison page outline and facts page. Check every claim against their site; never invent features, prices or customers.
2. **Comparison page** ("[Brand] vs [main competitor]"):
   - an honest intro;
   - a feature table;
   - "who should choose which";
   - 3–5 FAQs.
   - Fair to the competitor: AI engines and readers trust balanced pages.
3. **FAQ page:** the buyer questions where they lost (see the report's "Question-by-question evidence"), answered in 40–80 words each, concrete and factual.
4. Send both as one Google Doc (comment access). Include a note on where to publish them and how to link them from the homepage or footer.

## Day 2–5: outreach (about 2 h)

1. In the report, open **Where AI gets its information**, then the outreach list. Pick the top 5 pages that mention competitors but not the customer, preferring "best of" lists and review pages that are still updated.
2. Find the right contact for each: the author or editor named on the page, or the site's contact or "suggest a tool" form. Use only public contact routes.
3. Send a personalised pitch from your address, cc the customer. Start from the report's drafted pitch emails:

> Subject: A suggestion for "[article title]"
>
> Hi [editor],
>
> I work with [Brand]. [One sentence on why it fits that list specifically, e.g. "it's the only one of the tools you list with X"]. Happy to send a demo login, screenshots or pricing details if you're updating the piece.
>
> [your name], on behalf of [Brand]
> WhyThem · [your postal address]
> Not the right person, or not interested? Reply "unsubscribe" and I won't email you again.

   This is a commercial email to someone who didn't ask for it, so it needs the postal address and opt-out line (CAN-SPAM; CASL for Canadian sites). Use the same address as `POSTAL_ADDRESS` in Vercel. If an editor opts out, don't contact them again for any customer.

4. Follow up once after 4 days if there's no reply. Never more than once.
5. Log each pitch (page, contact route, date, reply) in a short table in the Google Doc.

## Day 3–6: walkthrough (about 20 min)

Record a 5–8 minute screen video (Loom or similar) walking through:
- the score;
- who wins and why;
- the pages AI reads;
- the top 3 fixes;
- what you've done for them.

Send the link.

## Day 6–7: deliver and close

1. Final email:
   - the Doc with the pages;
   - the outreach log;
   - the video;
   - a reminder that the free re-run is available from day 7 to day 60 (button at the top of their report).
2. Set the order to **delivered** in `/admin`.
3. Day 3 after delivery: the automatic feedback email asks for a quote. Only publish one with their written OK.

## If you'll miss the 7 days

Email the customer before the deadline and offer a full refund (Stripe → Payments → Refund). Refunds reduce hackathon profit, but a broken promise is worse.
