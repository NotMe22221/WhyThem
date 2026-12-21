import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import type { Metadata } from "next";
import { CheckoutFlow } from "@/components/CheckoutFlow";
import { PRESETS } from "@/lib/pipeline/presets";

export const metadata: Metadata = { title: "Checkout — WhyThem", robots: { index: false } };

async function CheckoutPageInner(props: PageProps<"/checkout">) {
  const sp = await props.searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const tier = s("tier") === "snapshot" ? "snapshot" : "pro";
  return (
    <CheckoutFlow
      initialTier={tier}
      initialDomain={s("domain")}
      teaserId={s("teaser") || undefined}
      teaserToken={s("tt") || undefined}
      maxPrompts={{ snapshot: PRESETS.snapshot.promptCount, pro: PRESETS.pro.promptCount }}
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
