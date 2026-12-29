import type { Metadata } from "next";
import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { LICENSE_COPY } from "@/lib/offer-copy";
import { LicenseLookup } from "./LicenseTools";

export const metadata: Metadata = pageMeta({
  title: "Your license",
  description: "Check how many reports are left on a WhyThem license key, see which websites used it, and run the next report.",
  path: "/license",
  noindex: true,
});

export default function LicensePage() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-24 pt-12 sm:pt-16">
      <p className="kicker">License</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Your license</h1>
      <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
        Paste your license key to see how many reports are left and which websites used it, or run the next report. {LICENSE_COPY.promise}
      </p>
      <div className="mt-8">
        <LicenseLookup />
      </div>
      <p className="mt-10 max-w-xl text-sm leading-relaxed text-muted">
        No license yet?{" "}
        <Link href="/pricing#licenses" className="btn-link">
          See license prices
        </Link>
        . Lost your key? Reply to your license email and we&apos;ll help.
      </p>
    </div>
  );
}
