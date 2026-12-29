import { Suspense } from "react";
import type { Metadata } from "next";
import { PageLoading } from "@/components/PageLoading";
import { LicenseReveal } from "../LicenseTools";

export const metadata: Metadata = { title: "Your license key", robots: { index: false, follow: false } };

/** Stripe returns here after a license purchase (?o=<order>&rt=<one-time reveal token>): the key is shown once. */
async function Inner(props: PageProps<"/license/new">) {
  const sp = await props.searchParams;
  const o = typeof sp.o === "string" ? sp.o : "";
  const rt = typeof sp.rt === "string" ? sp.rt : "";
  return (
    <div className="mx-auto max-w-2xl px-5 pb-24 pt-14 sm:pt-20">
      {o && rt ? (
        <LicenseReveal orderId={o} token={rt} />
      ) : (
        <>
          <h1 className="text-3xl font-semibold tracking-tight text-balance">Your license key</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted">
            Your key was shown here once and emailed to you. <a href="/license" className="btn-link">Check or use your key</a>.
          </p>
        </>
      )}
    </div>
  );
}

export default function LicenseNewPage(props: PageProps<"/license/new">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <Inner {...props} />
    </Suspense>
  );
}
