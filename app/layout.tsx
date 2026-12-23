import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RefCapture } from "@/components/RefCapture";
import { FooterExtras, LeaderboardFooterLink } from "@/components/FooterExtras";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { appUrl } from "@/lib/env";
import { INDEPENDENCE } from "@/lib/seo";
import { ARTICLES } from "@/lib/content-pages";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "WhyThem — See who ChatGPT recommends instead of you", template: "%s · WhyThem" },
  description:
    "WhyThem asks ChatGPT, Perplexity, Gemini, Claude and Google's AI Overviews the questions your buyers ask, and shows who they recommend, which pages they read, and what to fix. One-time report.",
  metadataBase: new URL(appUrl),
  openGraph: {
    type: "website",
    siteName: "WhyThem",
    title: "See who ChatGPT recommends instead of you",
    description: "Free check in 60 seconds: who ChatGPT, Gemini, Perplexity, Claude and Google AI Overviews recommend instead of you, and what to fix.",
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        <header className="site-chrome no-print border-b border-line/70 bg-background/80 backdrop-blur sticky top-0 z-30">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
            <Link href="/" aria-label="WhyThem home" className="flex items-center gap-2 font-semibold tracking-tight">
              {/* Drawn with CSS so text extractors read the brand as "WhyThem", not "W?WhyThem". */}
              <span aria-hidden="true" data-mark="W?" className="grid h-7 w-7 place-items-center rounded-lg bg-foreground text-[13px] text-white before:content-[attr(data-mark)]" />
              WhyThem
            </Link>
            <nav className="flex items-center gap-4 text-sm text-muted sm:gap-5" aria-label="Main">
              <Link href="/pricing" className="hover:text-foreground">Pricing</Link>
              <Link href="/agencies" className="hidden hover:text-foreground sm:inline">Agencies</Link>
              <Link href="/methodology" className="hidden hover:text-foreground sm:inline">Methodology</Link>
              <Link href="/#check" className="rounded-lg bg-foreground px-3 py-1.5 font-medium text-white hover:bg-black">Free check</Link>
            </nav>
          </div>
        </header>
        <RefCapture />
        {/* No Suspense here: static page content must be in the HTML itself, so crawlers that don't run JavaScript can read it.
            Pages that read request-time data wrap that part in their own Suspense. */}
        <main className="flex-1">{children}</main>
        <footer className="site-chrome no-print border-t border-line/70 py-10 text-sm text-muted">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p>© 2026 WhyThem. One-time AI search visibility reports.</p>
              <p className="mt-1 text-xs">{INDEPENDENCE} ChatGPT, Gemini, Claude, Perplexity and Google are trademarks of their owners.</p>
              <FooterExtras />
            </div>
            <div className="flex flex-wrap gap-5">
              <Link href="/pricing">Pricing</Link>
              <Link href="/agencies">Agencies</Link>
              <Link href="/sample">Sample report</Link>
              <Suspense fallback={null}>
                <LeaderboardFooterLink />
              </Suspense>
              <Link href="/methodology">Methodology</Link>
              <Link href="/about">About</Link>
              <Link href="/legal/terms">Terms</Link>
              <Link href="/legal/privacy">Privacy</Link>
              <Link href="/legal/refunds">Refunds</Link>
            </div>
          </div>
          <nav aria-label="Guides" className="mx-auto mt-6 flex max-w-6xl flex-wrap gap-x-5 gap-y-2 px-5 text-xs">
            <span className="font-medium text-foreground">Guides:</span>
            {ARTICLES.map((a) => (
              <Link key={a.path} href={a.path}>
                {a.short}
              </Link>
            ))}
          </nav>
        </footer>
      </body>
    </html>
  );
}
