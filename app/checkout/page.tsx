import { io } from "next/cache";
import { Suspense } from "react";
import { asc, eq } from "drizzle-orm";
import { PageLoading } from "@/components/PageLoading";
import type { Metadata } from "next";
import { CheckoutFlow } from "@/components/CheckoutFlow";
import { PRESETS } from "@/lib/pipeline/presets";
import { liveSlots } from "@/lib/slots";
import { priceToken } from "@/lib/price-token";
import { ladderView, slotLine, type LadderTier } from "@/lib/ladder";
import { getLadder } from "@/lib/slots";
import { getLaunchDeal } from "@/lib/promos";
import { activeHold, heldOrLive, holdUntilUtc } from "@/lib/price-hold";
import { PRICE_GRACE_MS } from "@/lib/money";
import { nowMs } from "@/lib/time";
import { getReport, tokenOk } from "@/lib/reports";
import { getDb, schema } from "@/lib/db";
import { upgradableSnapshot, upgradeCreditCents } from "@/lib/upgrade";
import { dfyBlockMessage, dfyUpgradeFor, dfyUpgradePriceCents, isDfyUpgrade } from "@/lib/dfy-upgrade";
import { DfyUpgradeCheckout } from "./DfyUpgradeCheckout";
import { RerunCheckout } from "./RerunCheckout";
import { LicenseCheckout } from "./LicenseCheckout";
import { LICENSE_IDS, isLicenseId, type LicenseId } from "@/lib/pipeline/presets";
import { licenseQuote } from "@/lib/license-pricing";
import { LADDER, type Slots } from "@/lib/ladder";
import { checkExtraRerun, extraRerunMessage } from "@/lib/rerun";
import { TIERS } from "@/lib/pipeline/presets";
import { customerFor, readyRewards, FRIEND_COOKIE, FRIEND_RE } from "@/lib/friend-referral";
import { friendReferralsOn } from "@/lib/env";
import { cookies } from "next/headers";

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
      domain: r.domain,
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
  const slots = await liveSlots();
  // Prefill the email the visitor already gave in the free check, and show its 48-hour price hold (lib/price-hold; the
  // server checks it again at payment).
  let initialEmail = "";
  let hold: { domain: string; expiresAt: string; cents: { snapshot: number; pro: number }; untilUtc: string } | undefined;
  if (s("teaser") && s("tt")) {
    const t = await getReport(s("teaser"));
    if (t && tokenOk(t.accessToken, s("tt"))) {
      initialEmail = t.email ?? "";
      const h = t.kind === "teaser" && !t.agencyId && !t.whiteLabel ? activeHold(t.config, nowMs()) : null;
      if (h) hold = { domain: t.domain, expiresAt: h.expiresAt, cents: heldOrLive(h, { snapshot: slots.snapshot.priceCents, pro: slots.pro.priceCents }), untilUtc: holdUntilUtc(h.expiresAt) };
    }
  }

  // A report-credit license: one payment, N reports, never discounted.
  if (isLicenseId(s("tier"))) return licensePage(s("tier") as LicenseId, slots);

  // A $39 re-run of the newest run (linked from the report, the plan and emails), or a free one with a friend reward.
  if (s("tier") === "rerun") return rerunPage(s("rerunOf"), s("rt"), s("credit") === "1", slots.pro.priceCents);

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
  const friendCode = (await cookies()).get(FRIEND_COOKIE)?.value ?? "";
  // The ladder from the live counts (the same ones that price this page); earlier steps' prices from the cached replay.
  const { history } = await getLadder();
  const sold = { snapshot: slots.snapshot.sold, pro: slots.pro.sold, dfy: slots.dfy.sold };
  const ladder = (t: LadderTier) => ladderView(sold, t, history);
  const tokens = { snapshot: priceToken("snapshot", slots.snapshot.priceCents), pro: priceToken("pro", slots.pro.priceCents), dfy: priceToken("dfy", slots.dfy.priceCents) };
  return (
    <CheckoutFlow
      friendInvite={!up && friendReferralsOn() && FRIEND_RE.test(friendCode)}
      upgrade={up ? { id: up.id, token: s("ut"), creditCents: await upgradeCreditCents(up, slots.pro.priceCents) } : undefined}
      initialTier={tier}
      initialDfy={(s("dfy") === "1" || s("tier") === "dfy") && !up}
      initialDomain={saved?.domain ?? s("domain")}
      initialEmail={saved?.email || initialEmail}
      licenseFromSession={s("license") === "1"}
      initialDraft={saved?.draft}
      teaserId={s("teaser") || undefined}
      teaserToken={s("tt") || undefined}
      maxPrompts={{ snapshot: PRESETS.snapshot.promptCount, pro: PRESETS.pro.promptCount }}
      prices={{ snapshot: slots.snapshot.priceCents, pro: slots.pro.priceCents, dfy: slots.dfy.priceCents }}
      priceTokens={tokens}
      slotNotes={{ snapshot: slotLine(slots.snapshot), pro: slotLine(slots.pro), dfy: slotLine(slots.dfy) }}
      hold={up ? undefined : hold}
      ladders={{ snapshot: ladder("snapshot"), pro: ladder("pro"), dfy: ladder("dfy") }}
      graceMinutes={tokens.pro ? PRICE_GRACE_MS / 60_000 : null}
      deal={await getLaunchDeal()}
    />
  );
}

/** The license checkout: the three licenses priced from the live ladder, each with its tier's signed price. */
function licensePage(initial: LicenseId, slots: Slots) {
  const prices = { snapshot: slots.snapshot.priceCents, pro: slots.pro.priceCents };
  const options = LICENSE_IDS.map((id) => {
    const q = licenseQuote(id, prices);
    const t = slots[q.tier];
    return {
      id,
      tier: q.tier,
      label: q.label,
      reports: q.reports,
      priceCents: q.priceCents,
      perReportCents: q.perReportCents,
      singleCents: q.singleCents,
      savingCents: q.savingCents,
      priceToken: priceToken(q.tier, t.priceCents),
      slotsLeft: t.left,
      nextCents: t.nextCents,
    };
  });
  return <LicenseCheckout options={options} initial={initial} step={LADDER.STEP_CENTS} perSlot={LADDER.PER_SLOT} />;
}

/** The $39 re-run checkout, or a notice saying why this link can't be used (with a link to the right report). */
async function rerunPage(id: string, token: string, credit: boolean, proCents: number) {
  const r = id && token ? await getReport(id).catch(() => null) : null;
  if (!r || !tokenOk(r.accessToken, token)) return <Notice title="Re-run" text="This re-run link isn't valid. Open it again from your report or your email." href="/reports" cta="Find your reports" />;
  const back = `/r/${r.id}?t=${encodeURIComponent(token)}`;
  const { eligibility: e } = await checkExtraRerun(r);
  if (!e.ok) {
    if (e.reason === "not_newest" && e.newest) {
      const newest = e.newest;
      return <Notice title="Re-run" text={extraRerunMessage(e)} href={`/checkout?${new URLSearchParams({ tier: "rerun", rerunOf: newest.id, rt: newest.accessToken, ...(credit ? { credit: "1" } : {}) })}`} cta="Re-run the newest report" secondary={{ href: `/r/${newest.id}?t=${encodeURIComponent(newest.accessToken)}`, label: "See the newest report" }} />;
    }
    return <Notice title="Re-run" text={extraRerunMessage(e)} href={back} cta="Back to your report" />;
  }
  const db = await getDb();
  const prompts = await db.select({ id: schema.prompts.id }).from(schema.prompts).where(eq(schema.prompts.reportId, r.id));
  const competitors = Array.isArray(r.competitors) ? r.competitors.length : 0;
  const brand = (r.metrics as { site?: { brandName?: string } } | null)?.site?.brandName ?? r.domain;
  // A Snapshot can instead be upgraded to Pro (50 questions, a re-run included), with what they paid counted.
  const up = r.kind === "snapshot" && r.source !== "rerun" && !r.whiteLabel ? await upgradableSnapshot(r.id, token) : null;
  const upgrade = up ? { toPayCents: proCents - (await upgradeCreditCents(up, proCents)), creditCents: await upgradeCreditCents(up, proCents), href: `/checkout?${new URLSearchParams({ tier: "pro", domain: r.domain, upgrade: r.id, ut: token })}` } : null;
  // Rewards already unlocked stay usable even while new referrals are paused.
  const rewards = credit && r.email ? (await readyRewards((await customerFor(r.email)).id)).length : 0;
  return (
    <RerunCheckout
      reportId={r.id}
      token={token}
      brand={brand}
      domain={r.domain}
      email={r.email}
      kind={r.kind as "snapshot" | "pro"}
      questions={prompts.length}
      competitors={competitors}
      reportDate={new Date(r.completedAt ?? r.createdAt).toISOString()}
      priceCents={TIERS.rerun.priceCents}
      upgrade={upgrade}
      creditAsked={credit}
      rewardReady={rewards > 0}
      reportHref={back}
    />
  );
}

/** An owner's link that can't be used right now: say why, and lead back to the report. */
function Notice({ text, href, title = "Done-for-you", cta = "Back to your report", secondary }: { text: string; href: string; title?: string; cta?: string; secondary?: { href: string; label: string } }) {
  return (
    <div className="mx-auto max-w-2xl px-5 pb-24 pt-14 sm:pt-20">
      <h1 className="text-3xl font-semibold tracking-tight text-balance">{title}</h1>
      <p role="status" className="mt-4 text-[15px] leading-relaxed text-muted">
        {text}
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <a href={href} className="btn-primary">
          {cta}
        </a>
        {secondary && (
          <a href={secondary.href} className="btn-ghost">
            {secondary.label}
          </a>
        )}
      </div>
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
