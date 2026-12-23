import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-24">
      <p className="eyebrow">404</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">This page doesn&apos;t exist.</h1>
      <p className="mt-3 text-muted">If you followed a link to a report, check that you copied the whole link, including the part after &ldquo;?t=&rdquo;.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/#check" className="btn-primary">Run a free check</Link>
        <Link href="/pricing" className="btn-ghost">Pricing</Link>
        <Link href="/sample" className="btn-ghost">Sample report</Link>
      </div>
    </div>
  );
}
