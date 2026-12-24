import Link from "next/link";
import type { Metadata } from "next";
import { promo } from "@/lib/promos";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-24 sm:py-32">
      <p className="font-mono text-sm text-muted">404</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">This page doesn&apos;t exist.</h1>
      <p className="mt-4 max-w-[55ch] text-lg leading-relaxed text-muted">
        If you followed a link to a report, check that you copied the whole link, including the part after &ldquo;?t=&rdquo; (or &ldquo;?s=&rdquo;).
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link href="/#check" className="btn-accent">
          Run a free check
        </Link>
        <Link href="/sample" className="btn-ghost">
          Sample report
        </Link>
        <Link href="/pricing" className="btn-ghost">
          Pricing
        </Link>
      </div>
      <p className="mt-10 text-[15px] leading-relaxed text-muted">
        Lost the link to a report you bought?{" "}
        <Link href="/reports" className="font-medium text-foreground underline decoration-line-strong underline-offset-4 hover:decoration-foreground">
          Email me my report links
        </Link>
      </p>
      <p className="mt-8 text-sm text-muted">
        Since you got lost: code <span className="font-mono font-medium text-foreground">{promo("LOST404").code}</span> takes 20% off any report at checkout.
      </p>
    </div>
  );
}
