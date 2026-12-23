import { io } from "next/cache";
import { Suspense } from "react";
import { asc, eq } from "drizzle-orm";
import { PageLoading } from "@/components/PageLoading";
import type { Metadata } from "next";
import { CheckoutFlow } from "@/components/CheckoutFlow";
import { PRESETS, TIERS } from "@/lib/pipeline/presets";
import { LAUNCH, currentProCents, currentlyLaunch } from "@/lib/pricing";
import { getReport, tokenOk } from "@/lib/reports";
import { getDb, schema } from "@/lib/db";
import { UPGRADE_CREDIT_CENTS, upgradableSnapshot } from "@/lib/upgrade";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

/** Reopen an unpaid draft on step 2 (e.g. the buyer pressed "back" on Stripe), so their edits and email aren't lost. */
async function savedDraft(id: string, token: string) {
  if (!id || !token) return null;
  const r = await getReport(id).catch(() => null);
  if (!r || !tokenOk(r.accessToken, token) || !["draft", "awaiting_payment"].includes(r.status) || (r.kind !== "snapshot" && r.kind !== "pro")) return null;
  const db = await getDb();
  const prompts = await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, r.id)).orderBy(asc(schema.prompts.position));
  const competitors = ((r.competitors as { name: string; domain: string }[] | null) ?? []).map((c) => ({ name: c.name, domain: c.domain ?? "" }));
  if (!prompts.length || !competitors.length) return null;
  const [brand] = await db.select().from(schema.brands).where(eq(schema.brands.domain, r.domain));
  const site = (brand?.siteAnalysis ?? null) as { brandName?: string; logo?: string; profile?: { category?: string } } | null;
  const profile = (brand?.profile ?? null) as { category?: string } | null;
  return {
    kind: r.kind as "snapshot" | "pro",
    domain: r.domain,
    email: r.email ?? "",
    draft: {
      id: r.id,
      token,
      brandName: site?.brandName ?? brand?.name ?? r.domain,
      category: site?.profile?.category ?? profile?.category ?? "",
      logo: site?.logo,
      competitors,
      prompts: prompts.map((p) => ({ text: p.text, intent: p.intent })),
    },
  };
}

async function CheckoutPageInner(props: PageProps<"/checkout">) {
  await io();
  const sp = await props.searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  // Prefill the email the visitor already gave in the free check.
  let initialEmail = "";
  if (s("teaser") && s("tt")) {
    const t = await getReport(s("teaser"));
    if (t && tokenOk(t.accessToken, s("tt"))) initialEmail = t.email ?? "";
  }
  const up = await upgradableSnapshot(s("upgrade"), s("ut"));
  if (up) initialEmail = up.email ?? initialEmail;
  const saved = up ? null : await savedDraft(s("draft"), s("dt"));
  const tier = saved ? saved.kind : s("tier") === "snapshot" && !s("upgrade") ? "snapshot" : "pro";
  return (
    <CheckoutFlow
      upgrade={up ? { id: up.id, token: s("ut"), creditCents: UPGRADE_CREDIT_CENTS } : undefined}
      initialTier={tier}
      initialDfy={s("dfy") === "1" && !up}
      dfyCents={TIERS.dfy.priceCents}
      initialDomain={saved?.domain ?? s("domain")}
      initialEmail={saved?.email || initialEmail}
      initialDraft={saved?.draft}
      teaserId={s("teaser") || undefined}
      teaserToken={s("tt") || undefined}
      maxPrompts={{ snapshot: PRESETS.snapshot.promptCount, pro: PRESETS.pro.promptCount }}
      proCents={currentProCents()}
      launchLabel={currentlyLaunch() ? LAUNCH.label : undefined}
    />
  );
}

export default function CheckoutPage(props: PageProps<"/checkout">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <CheckoutPageInner {...props} />
    </Suspense>
  );
}
