# Search and AI-engine setup (owner steps, ~30 minutes)

The site is ready to be crawled: one canonical domain (www.whythem.dev), a sitemap with real dates, structured data, `llms.txt`, and page content in the HTML. These steps need your own accounts, so only you can do them. Do them in this order.

## 1. Google Search Console (10 min)
1. Go to https://search.google.com/search-console and add a **Domain** property: `whythem.dev`.
2. Google shows a TXT record. Add it at your DNS host (Vercel: Project → Settings → Domains, or `vercel dns add whythem.dev @ TXT "google-site-verification=…"`), then click Verify.
3. Sitemaps → submit `https://www.whythem.dev/sitemap.xml`.
4. URL inspection → Request indexing for `/`, `/pricing`, `/sample`, `/about`, `/free-ai-visibility-checker` and `/why-ai-recommends-your-competitor`.
5. Settings → make sure the site is **not** excluded from generative AI features. That control decides whether AI Overviews and AI Mode can use your pages.

## 2. Bing Webmaster Tools (5 min). ChatGPT search leans on Bing's index.
1. https://www.bing.com/webmasters → Sign in → **Import from Google Search Console** (it verifies automatically).
2. Submit the same sitemap. Bing also shows an AI Performance report: check it weekly.

## 3. Brave Search (2 min). Some AI assistants use Brave's index.
Submit the main pages at https://search.brave.com/submit-url.

## 4. Email trust (5 min). This also unblocks follow-up emails.
- In Vercel, set `POSTAL_ADDRESS` (a PO box or virtual mailbox is fine), then redeploy. Until it's live, every follow-up and checkout-recovery email is skipped. Check it worked: the address shows in the site footer and on /legal/terms. Use the same address in every hand-sent cold email (`LAUNCH_KIT.md` §7).
- Add a DMARC record: TXT `_dmarc.whythem.dev` = `v=DMARC1; p=none; rua=mailto:reports@whythem.dev`.

## 5. Profiles AI engines read (do over the next week)
AI answers lean heavily on third-party pages: "best X" lists, review sites, Reddit and YouTube. Create the free profiles:
- G2: https://www.g2.com/get-started/create-a-profile (AI search visibility / AEO category)
- Capterra: https://digital-markets.gartner.com/capterra-vendor-signup
- AlternativeTo: suggest WhyThem as an alternative on the Profound, Otterly.AI, Peec AI and HubSpot AI Search Grader pages
- SaaSHub: https://www.saashub.com/services/submit
- Crunchbase: https://www.crunchbase.com/add-new
- YouTube: upload `whythem-launch-film-evergreen-16x9.mp4` with its `.srt` captions. Use a question-style title, e.g. "Who does AI recommend instead of you? (free check, about a minute)". Start the description with the one-line description below.

Use this one-line description everywhere, word for word:
> WhyThem is an independent AI search visibility tool: it asks ChatGPT, Perplexity, Gemini, Claude and Google AI Overviews the questions a company's buyers ask, live with web search on, and shows which brands they recommend instead, which pages they cite, and what to fix.

## 6. AI leaderboards (biggest citable asset)
Published boards go into the sitemap and `llms.txt` automatically when you save them, and `/ai-leaderboard` joins the sitemap once the first one is live. Each board costs about $5 in API calls; aim for 5–10 categories from `/admin/leaderboards` (for example CRM, email marketing, project management, help desk, SEO tools). After publishing, open https://www.whythem.dev/ai-leaderboard to check they show, then re-submit the sitemap in Search Console and Bing.
