import { io } from "next/cache";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import type { Metadata } from "next";
import { CheckoutFlow } from "@/components/CheckoutFlow";
import { PRESETS, TIERS } from "@/lib/pipeline/presets";
import { LAUNCH, currentProCents, currentlyLaunch } from "@/lib/pricing";
import { getReport, tokenOk } from "@/lib/reports";
import { UPGRADE_CREDIT_CENTS, upgradableSnapshot } from "@/lib/upgrade";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

async function CheckoutPageInner(props: PageProps<"/checkout">) {
  await io();
  const sp = await props.searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const tier = s("tier") === "snapshot" && !s("upgrade") ? "snapshot" : "pro";
  // Prefill the email the visitor already gave in the free check.
  let initialEmail = "";
  if (s("teaser") && s("tt")) {
    const t = await getReport(s("teaser"));
    if (t && tokenOk(t.accessToken, s("tt"))) initialEmail = t.email ?? "";
  }
  const up = await upgradableSnapshot(s("upgrade"), s("ut"));
  if (up) initialEmail = up.email ?? initialEmail;
  return (
    <CheckoutFlow
      upgrade={up ? { id: up.id, token: s("ut"), creditCents: UPGRADE_CREDIT_CENTS } : undefined}
      initialTier={tier}
      initialDfy={s("dfy") === "1" && !up}
      dfyCents={TIERS.dfy.priceCents}
      initialDomain={s("domain")}
      initialEmail={initialEmail}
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
