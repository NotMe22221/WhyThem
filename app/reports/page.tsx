import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { RESEND_REPLY } from "@/lib/reports";

export const metadata: Metadata = pageMeta({
  title: "Email me my report links",
  description: "Lost the link to your WhyThem report? Enter the email you used and we'll send every report, action plan and re-run link for it.",
  path: "/reports",
  noindex: true,
});

/** The status line after a submit. Reads the query string, so it renders per request inside Suspense. */
async function Status({ searchParams }: { searchParams: PageProps<"/reports">["searchParams"] }) {
  const sp = await searchParams;
  if (sp.sent)
    return (
      <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-relaxed text-emerald-900">
        {RESEND_REPLY}
      </p>
    );
  if (sp.busy)
    return (
      <p role="alert" className="mt-4 text-sm text-red-700">
        Too many requests from this connection. Try again in an hour.
      </p>
    );
  if (sp.invalid)
    return (
      <p role="alert" className="mt-4 text-sm text-red-700">
        Enter a valid email address.
      </p>
    );
  return null;
}

export default function ReportsPage(props: PageProps<"/reports">) {
  return (
    <div className="mx-auto max-w-md px-5 py-16 sm:py-24">
      <h1 className="text-3xl font-semibold tracking-tight text-balance">Email me my report links</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted">
        Lost the link to your report? Enter the email you used at checkout or for your free check. We&apos;ll email every report for that address, with its
        action plan and re-run status. Links only ever go to that address.
      </p>
      <Suspense fallback={null}>
        <Status searchParams={props.searchParams} />
      </Suspense>
      <form action="/api/reports/resend" method="post" className="card mt-6 space-y-3 p-6">
        <label htmlFor="resend-email" className="field-label">
          Your email
        </label>
        <input id="resend-email" className="input" type="email" name="email" placeholder="you@company.com" autoComplete="email" required maxLength={200} />
        <button className="btn-primary w-full">Email me my links</button>
      </form>
      <p className="mt-6 text-sm text-muted">
        Agency customer? <Link href="/agency/signin" className="underline decoration-line-strong underline-offset-4 hover:text-foreground">Sign in to your dashboard</Link> instead.
      </p>
    </div>
  );
}
