# WhyThem: AI search visibility reports

WhyThem shows a business which brands ChatGPT, Gemini, Google AI Overviews, Perplexity and Claude recommend instead of them, which pages those engines cite, and what to fix. Each report is a one-time purchase with no subscription.

| Tier | Price | What you get |
|---|---|---|
| Free check | $0 | 5 questions × 2 engines. Used as the lead magnet and outreach hook. |
| Snapshot | $49 | 30 questions × 5 engines, leaderboard, cited-source map, technical checks, 30/60/90 plan |
| Pro | $149 | 50 questions × 6 engines × 3 runs, outreach list, fact-check, fix kit |
| Done-for-you | $490 | Pro Report plus written pages, editor pitches and a walkthrough within 7 days (see `marketing/DFY_PLAYBOOK.md`) |
| Agency packs | $129 / $399 / $999 | 3, 10 or 25 white-label reports (1 free trial report per agency) |
| Re-run add-on | $39 | The same questions re-run after 30 days |

## Run it locally (no accounts needed)

```bash
npm install
npm run dev           # http://localhost:3000
```

You don't need any keys to try it:
- The database falls back to embedded PGlite in `.data/`.
- Engines without keys return clearly labelled **demo** answers.
- Without Stripe, checkout runs the report straight away and marks the order `dev_unpaid`, so it never counts as revenue.

Useful commands:

```bash
npm test                                   # unit tests (matcher, scoring, domains)
npm run typecheck
npm run smoke -- acme.io pro               # run a full report from the CLI
SOURCE=sample npm run smoke -- acme.io pro # creates the report shown on /sample
npm run profit                             # contest-formula profit (add -- --csv for order export)
```

## Go live

1. **Accounts and keys.** Put these in Vercel env vars (see `.env.example`):
   - Context.dev
   - DataForSEO
   - Perplexity
   - Anthropic
   - OpenAI
   - Stripe (live mode)
   - Resend, with your sending domain verified
   - Neon (`DATABASE_URL`)
   - `ADMIN_PASSWORD`, `SESSION_SECRET` (32+ random characters, `openssl rand -base64 48`), `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`
   - Upgrading a deployment that already emailed unsubscribe links (they were signed with the admin password): first set `LEGACY_UNSUB_SECRET` to the CURRENT `ADMIN_PASSWORD` value (or to `STRIPE_WEBHOOK_SECRET` if no password was set), then deploy, then rotate `ADMIN_PASSWORD`. Old unsubscribe links keep working until 2027-04-01 and never reveal anything about the new password.
   - `SUPPORT_EMAIL` and `POSTAL_ADDRESS` (shown in the footer and legal pages; follow-up emails are not sent until `POSTAL_ADDRESS` is set, as CAN-SPAM requires it)
2. **Database.** Run `npm run db:migrate` against Neon (migrations are in `./drizzle`).
3. **Stripe webhook.**
   - URL: `https://YOURDOMAIN/api/stripe/webhook`
   - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed`, `charge.dispute.funds_withdrawn`, `charge.dispute.funds_reinstated`
   - Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.
4. **Deploy to Vercel.** `vercel.json` schedules `/api/cron/resume` every 15 minutes to resume stalled reports.
5. **Smoke test.** Run one real report end to end, then check `/admin` to confirm costs are being logged.
6. **Set `DEMO_MODE=off`.**

## How it works

| Where | What it does |
|---|---|
| `lib/pipeline/runner.ts` | Durable pipeline: site analysis → competitors → buyer questions → engine fan-out → extraction → metrics → outreach → fixes / fix kit / summary. Every step is stored in Postgres, so a re-trigger resumes instead of starting over. |
| `lib/engines/` | One adapter per engine, plus the demo adapter. |
| `lib/analysis/` | Brand matching, scoring (mention rate with Wilson interval, share of voice, citations, sentiment), and evidence-ranked recommendations. |
| `lib/contextdev.ts` | Brand data, URL map, scraping, search and live web answers from Context.dev. |
| `lib/costs.ts` | Every paid API call is logged to `cost_ledger`, so `/admin` and `npm run profit` match the contest formula. |
| `/r/[id]`, `/t/[id]` | Report and teaser pages. Access needs the secret `?t=` token. Use "Download PDF" to print. |
| `/agency` | Magic-link sign-in, credits, white-label settings, client reports. |
| `/admin` | Profit, costs by provider, funnel, orders and reports. |

See `DECISIONS.md` for the architecture choices.
