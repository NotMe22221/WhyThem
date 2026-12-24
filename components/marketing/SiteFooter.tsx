import Link from "next/link";
import { Suspense } from "react";
import { FooterExtras, LeaderboardFooterLink } from "@/components/FooterExtras";
import { INDEPENDENCE } from "@/lib/seo";
import { ARTICLES } from "@/lib/content-pages";
import { BrandMark } from "@/components/marketing/BrandMark";

const link = "inline-flex min-h-10 items-center py-1 text-muted transition-colors hover:text-foreground sm:min-h-8";

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <nav aria-label={title}>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <ul className="mt-3 space-y-0.5 text-sm">{children}</ul>
    </nav>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-chrome no-print border-t border-line bg-white">
      {/* Phones on app pages (html[data-app], see app/layout.tsx): just the legal links and the independence line. */}
      <div className="footer-compact hidden px-5 py-5 text-xs leading-relaxed text-muted">
        <nav aria-label="Legal">
          <ul className="flex flex-wrap gap-x-5">
            <li><Link href="/legal/terms" className={link}>Terms</Link></li>
            <li><Link href="/legal/privacy" className={link}>Privacy</Link></li>
            <li><Link href="/legal/refunds" className={link}>Refunds</Link></li>
          </ul>
        </nav>
        <p className="mt-2">© 2026 WhyThem. {INDEPENDENCE}</p>
      </div>
      <div className="footer-full mx-auto max-w-6xl px-5 pt-14 pb-10">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-4">
            <Link href="/" aria-label="WhyThem home" className="inline-flex items-center gap-2 font-semibold tracking-tight">
              <BrandMark />
              WhyThem
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">One-time AI search visibility reports. Pay once, keep the report.</p>
            <FooterExtras />
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-[1fr_1.5fr_1fr_0.8fr] md:col-span-8">
            <Column title="Product">
              <li><Link href="/#check" className={link}>Free check</Link></li>
              <li><Link href="/pricing" className={link}>Pricing</Link></li>
              <li><Link href="/sample" className={link}>Sample report</Link></li>
              <li><Link href="/agencies" className={link}>Agencies</Link></li>
              <Suspense fallback={null}>
                <LeaderboardFooterLink className={link} />
              </Suspense>
            </Column>
            <Column title="Resources">
              {ARTICLES.map((a) => (
                <li key={a.path}>
                  <Link href={a.path} className={link}>
                    {a.short}
                  </Link>
                </li>
              ))}
            </Column>
            <Column title="Company">
              <li><Link href="/about" className={link}>About</Link></li>
              <li><Link href="/methodology" className={link}>Methodology</Link></li>
              <li><Link href="/reports" className={link}>Find my reports</Link></li>
              <li><Link href="/agency/signin" className={link}>Agency sign-in</Link></li>
            </Column>
            <Column title="Legal">
              <li><Link href="/legal/terms" className={link}>Terms</Link></li>
              <li><Link href="/legal/privacy" className={link}>Privacy</Link></li>
              <li><Link href="/legal/refunds" className={link}>Refunds</Link></li>
            </Column>
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-line pt-6 text-xs leading-relaxed text-muted md:flex-row md:justify-between md:gap-8">
          <p>© 2026 WhyThem</p>
          <p className="max-w-3xl md:text-right">
            {INDEPENDENCE} ChatGPT, Gemini, Claude, Perplexity and Google are trademarks of their owners.
          </p>
        </div>
      </div>
    </footer>
  );
}
