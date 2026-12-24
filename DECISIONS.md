# Decisions

1. **Background work uses `after()` plus a step-by-step DB pipeline, not a workflow engine.**
   - Each report step writes its results (prompts, `engine_runs` with a unique key, metrics) to Postgres.
   - A run lock (`locked_until`) prevents double runs.
   - A re-trigger skips work that is already done. Re-triggers come from the status poll, the 15-minute schedule, or a retry.
   - This keeps the stack small. Vercel Workflow is the upgrade path if runs ever exceed function limits.
2. **Embedded PGlite locally, Neon in production.** The same Drizzle schema and migrations are used for both, so the app runs with zero setup.
3. **Stripe Checkout with inline `price_data`.** There are no dashboard products to keep in sync. Fees and net amounts come from the balance transaction, so recorded profit matches the contest formula.
4. **Payment comes after a free draft.**
   - Snapshot and Pro first create a `draft` report: site analysis, competitors and questions.
   - The buyer edits the draft and then pays.
   - Drafts can never be locked or resumed by the pipeline, so they can't run unpaid.
5. **Demo mode is explicit.**
   - When an engine has no key, it returns deterministic synthetic answers.
   - Every page that shows them carries a banner.
   - In production, paid reports refuse to run on demo data.
6. **Recommendations are ranked by evidence, not by what's easy to sell.**
   - Off-site presence (lists, reviews, Reddit, Wikipedia, YouTube) comes first, then technical blockers, then content.
   - llms.txt and schema markup are labelled as optional hygiene with no proven effect.
7. **PDFs are rendered on the server with @react-pdf** (lib/pdf/report.tsx), not with a headless Chromium, which keeps the function small.
   - A render takes about 1 s of CPU, so the file is cached per report version in the shared remote cache (`'use cache: remote'`, lib/pdf/cache.ts). The version hashes completedAt, the white-label settings and the stored report data, so an edit or re-brand renders a fresh file.
   - Downloads are rate-limited to 30 per report per hour.
   - The browser's Print > Save as PDF stays as a fallback, with print CSS (repeated table headers, fix details expanded).
8. **The schedule uses a `path` target protected by `CRON_SECRET`.** A Next.js App Router route's build-output function path isn't stable enough to target directly. The route refuses requests in production if the secret is missing.
9. **Cache Components are on.**
   - Dynamic pages render inside Suspense boundaries.
   - Database reads are marked request-time with `await io()`.
