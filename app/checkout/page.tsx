import { io } from "next/cache";
import { Suspense } from "react";
import { asc, eq } from "drizzle-orm";
import { PageLoading } from "@/components/PageLoading";
import type { Metadata } from "next";
import { CheckoutFlow } from "@/components/CheckoutFlow";
import { PRESETS } from "@/lib/pipeline/presets";
import { liveSlots } from "@/lib/slots";
import { priceToken } from "@/lib/price-token";
import { slotLine } from "@/lib/ladder";
import { getReport, tokenOk } from "@/lib/reports";
import { getDb, schema } from "@/lib/db";
import { upgradableSnapshot, upgradeCreditCents } from "@/lib/upgrade";
import { dfyBlockMessage, dfyUpgradeFor, dfyUpgradePriceCents, isDfyUpgrade } from "@/lib/dfy-upgrade";
import { DfyUpgradeCheckout } from "./DfyUpgradeCheckout";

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
  const slots = await liveSlots();

  // Pro Report -> Done-for-you for an existing report (linked from the report and the plan).
  if (s("tier") === "dfy" && s("dfyFor")) {
    const dfy = await dfyUpgradeFor(s("dfyFor"), s("dt"));
    if (isDfyUpgrade(dfy)) {
      const r = dfy.report;
      const toPay = dfyUpgradePriceCents(slots.dfy.priceCents, dfy.paidCents);
      const brand = (r.metrics as { site?: { brandName?: string } } | null)?.site?.brandName ?? r.domain;
      return (
        <DfyUpgradeCheckout
          reportId={r.id}
          token={s("dt")}
          brand={brand}
          domain={r.domain}
          email={r.email}
          dfyCents={slots.dfy.priceCents}
          creditCents={slots.dfy.priceCents - toPay}
          toPayCents={toPay}
          priceToken={priceToken("dfy", slots.dfy.priceCents)}
          slotNote={slotLine(slots.dfy)}
          reportHref={`/r/${r.id}?t=${encodeURIComponent(s("dt"))}`}
        />
      );
    }
    const msg = dfyBlockMessage(dfy.blocked);
    if (msg) return <Notice text={msg} href={`/r/${s("dfyFor")}?t=${encodeURIComponent(s("dt"))}`} />;
  }

  const up = await upgradableSnapshot(s("upgrade"), s("ut"));
  if (up) initialEmail = up.email ?? initialEmail;
  const saved = up ? null : await savedDraft(s("draft"), s("dt"));
  const tier = saved ? saved.kind : s("tier") === "snapshot" && !s("upgrade") ? "snapshot" : "pro";
  return (
    <CheckoutFlow
      upgrade={up ? { id: up.id, token: s("ut"), creditCents: await upgradeCreditCents(up, slots.pro.priceCents) } : undefined}
      initialTier={tier}
      initialDfy={(s("dfy") === "1" || s("tier") === "dfy") && !up}
      initialDomain={saved?.domain ?? s("domain")}
      initialEmail={saved?.email || initialEmail}
      initialDraft={saved?.draft}
      teaserId={s("teaser") || undefined}
      teaserToken={s("tt") || undefined}
      maxPrompts={{ snapshot: PRESETS.snapshot.promptCount, pro: PRESETS.pro.promptCount }}
      prices={{ snapshot: slots.snapshot.priceCents, pro: slots.pro.priceCents, dfy: slots.dfy.priceCents }}
      priceTokens={{ snapshot: priceToken("snapshot", slots.snapshot.priceCents), pro: priceToken("pro", slots.pro.priceCents), dfy: priceToken("dfy", slots.dfy.priceCents) }}
      slotNotes={{ snapshot: slotLine(slots.snapshot), pro: slotLine(slots.pro), dfy: slotLine(slots.dfy) }}
    />
  );
}

/** An owner's upgrade link that can't be used right now: say why, and lead back to the report. */
function Notice({ text, href }: { text: string; href: string }) {
  return (
    <div className="mx-auto max-w-2xl px-5 pb-24 pt-14 sm:pt-20">
      <h1 className="text-3xl font-semibold tracking-tight text-balance">Done-for-you</h1>
      <p role="status" className="mt-4 text-[15px] leading-relaxed text-muted">
        {text}
      </p>
      <a href={href} className="btn-primary mt-8">
        Back to your report
      </a>
    </div>
  );
}

export default function CheckoutPage(props: PageProps<"/checkout">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <CheckoutPageInner {...props} />
    </Suspense>
  );
}
