import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import type { Metadata } from "next";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { io } from "next/cache";
import { toView } from "@/lib/view-load";
import { FullReport } from "@/components/report/FullReport";

export const metadata: Metadata = { title: "Sample report — WhyThem", description: "See a full AI search visibility report before you buy." };

/** Shows the latest completed report created with source "sample" (create one with: SOURCE=sample node --conditions=react-server --import tsx scripts/smoke.ts <domain> pro). */
async function SampleInner() {
  await io();
  const db = await getDb();
  const [r] = await db
    .select()
    .from(schema.reports)
    .where(and(eq(schema.reports.source, "sample"), eq(schema.reports.status, "complete")))
    .orderBy(desc(schema.reports.completedAt))
    .limit(1);
  if (!r) {
    return (
      <div className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="text-2xl font-semibold">Sample report coming soon</h1>
        <p className="mt-3 text-muted">
          In the meantime, <a className="underline" href="/#check">run a free check on your own site</a>.
        </p>
      </div>
    );
  }
  return (
    <div>
      <div className="no-print bg-stone-900 px-5 py-2 text-center text-sm text-white">
        This is a sample Pro Report.{" "}
        <a href="/pricing" className="underline">
          Get yours
        </a>
      </div>
      <FullReport r={toView(r)} />
    </div>
  );
}

export default function Sample() {
  return (
    <Suspense fallback={<PageLoading />}>
      <SampleInner />
    </Suspense>
  );
}
