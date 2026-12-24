import { Suspense } from "react";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { PageLoading } from "@/components/PageLoading";
import { getDb, schema } from "@/lib/db";
import { getReport, tokenOk } from "@/lib/reports";
import { GUARANTEE } from "@/lib/guarantee";
import { IconCheck, IconClock } from "@/components/app/icons";

export const metadata: Metadata = { title: "Done-for-you order", robots: { index: false } };

const day = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

/** After paying for a Pro -> Done-for-you upgrade: what happens next, and the way back to the report. Owner token only. */
async function DoneInner(props: PageProps<"/checkout/done">) {
  await io();
  const sp = await props.searchParams;
  const id = typeof sp.r === "string" ? sp.r : "";
  const t = typeof sp.t === "string" ? sp.t : "";
  const r = id ? await getReport(id) : null;
  if (!r || !tokenOk(r.accessToken, t)) notFound();
  const db = await getDb();
  const O = schema.orders;
  const [order] = await db
    .select()
    .from(O)
    .where(and(eq(O.tier, "dfy"), eq(O.reportId, r.id), sql`${O.metadata}->>'dfyFor' = ${r.id}`))
    .orderBy(desc(O.createdAt))
    .limit(1);
  const status = order?.status ?? "none";
  const paid = ["paid", "partially_refunded", "dev_unpaid"].includes(status);
  const waiting = !paid && (status === "processing" || (sp.paid === "1" && status === "pending"));
  const meta = (order?.metadata ?? {}) as { email?: string; dfy?: { dueAt?: string } };
  const due = meta.dfy?.dueAt ? new Date(meta.dfy.dueAt) : new Date((order?.paidAt ?? order?.createdAt ?? new Date()).getTime() + 7 * 86400e3);
  const q = `?t=${encodeURIComponent(t)}`;
  const email = r.email ?? meta.email;

  return (
    <div className="mx-auto max-w-2xl px-5 pb-24 pt-14 sm:pt-20">
      {paid ? (
        <>
          <p className="badge-accent gap-1.5">
            <IconCheck className="h-3.5 w-3.5" /> Payment received
          </p>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-balance">Done-for-you is booked for {r.domain}</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted">
            Thank you. We work from your Pro Report and deliver everything by <span className="font-medium text-foreground">{day(due)}</span>.
            {email ? ` We'll email ${email} shortly to check two details before we start writing.` : " We'll email you shortly to check two details before we start writing."}
          </p>
        </>
      ) : waiting ? (
        <>
          <p className="badge gap-1.5">
            <IconClock className="h-3.5 w-3.5" /> Waiting for Stripe
          </p>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-balance">Thanks! We&apos;re waiting for Stripe to confirm your payment</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted">
            Card payments take a few seconds; bank payments can take a few days. The 7 days start once it&apos;s confirmed. Refresh this page to check.
          </p>
        </>
      ) : (
        <>
          <h1 className="text-3xl font-semibold tracking-tight text-balance">No Done-for-you order for this report yet</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted">If you just paid, give it a minute and refresh. Otherwise you can start it from your report.</p>
        </>
      )}

      {paid && (
        <ol className="card mt-8 space-y-3 p-5 text-sm sm:p-6">
          {[
            "We email you to confirm what's changed recently and which competitor matters most.",
            "We write your comparison page and FAQ page, ready to publish.",
            "We pitch the editors of the top 5 pages AI cites in your category, with a follow-up.",
            "You get a recorded walkthrough of your results and what to do next.",
          ].map((x, i) => (
            <li key={x} className="flex gap-3">
              <span className="w-5 shrink-0 font-mono tabular-nums text-muted">{i + 1}</span>
              <span>{x}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <a href={`/r/${r.id}${q}`} className="btn-primary">
          Back to your report
        </a>
        <a href={`/p/${r.id}${q}`} className="btn-ghost">
          Open your action plan
        </a>
      </div>
      <p className="mt-6 text-xs leading-relaxed text-muted">{GUARANTEE.dfy}</p>
    </div>
  );
}

export default function DonePage(props: PageProps<"/checkout/done">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <DoneInner {...props} />
    </Suspense>
  );
}
