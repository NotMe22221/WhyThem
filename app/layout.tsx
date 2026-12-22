import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RefCapture } from "@/components/RefCapture";
import { FooterExtras, LeaderboardFooterLink } from "@/components/FooterExtras";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "WhyThem — See who ChatGPT recommends instead of you", template: "%s · WhyThem" },
  description:
    "WhyThem asks ChatGPT, Perplexity, Gemini, Claude and Google's AI Overviews the questions your buyers ask, and shows who they recommend, which pages they read, and what to fix. One-time report.",
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ??
      (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
  ),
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
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-foreground text-[13px] text-white">W?</span>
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
        <main className="flex-1">
          <Suspense fallback={<div className="mx-auto max-w-6xl px-5 py-24 text-sm text-muted">Loading…</div>}>{children}</Suspense>
        </main>
        <footer className="site-chrome no-print border-t border-line/70 py-10 text-sm text-muted">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p>© 2026 WhyThem. One-time AI search visibility reports.</p>
              <FooterExtras />
            </div>
            <div className="flex flex-wrap gap-5">
              <Link href="/agencies">Agencies</Link>
              <Link href="/sample">Sample report</Link>
              <Suspense fallback={null}>
                <LeaderboardFooterLink />
              </Suspense>
              <Link href="/methodology">Methodology</Link>
              <Link href="/legal/terms">Terms</Link>
              <Link href="/legal/privacy">Privacy</Link>
              <Link href="/legal/refunds">Refunds</Link>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
