import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RefCapture } from "@/components/RefCapture";
import { ConsoleHello } from "@/components/ConsoleHello";
import { NavBar, SiteNav } from "@/components/ui/SiteNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { BrandMark } from "@/components/marketing/BrandMark";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { appUrl } from "@/lib/env";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
// Mono is only used for small data labels, so it is not preloaded on every page.
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], preload: false });

export const metadata: Metadata = {
  title: { default: "WhyThem — See who AI recommends instead of you", template: "%s · WhyThem" },
  description:
    "WhyThem asks ChatGPT, Perplexity, Gemini, Claude and Google's AI Overviews the questions your buyers ask, and shows who they recommend, which pages they read, and what to fix. One-time report.",
  metadataBase: new URL(appUrl),
  // Declared here (the files live in public/, not app/) so a page can replace it: white-label report pages use the
  // agency's logo or a neutral icon instead (components/report/meta.ts). File-based app/ icons would be injected on every page.
  icons: { icon: [{ url: "/favicon.ico", sizes: "64x64", type: "image/x-icon" }], apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }] },
  openGraph: {
    type: "website",
    siteName: "WhyThem",
    title: "See who AI recommends instead of you",
    description: "Free check in 60 seconds: who ChatGPT, Gemini, Perplexity, Claude and Google AI Overviews recommend instead of you, and what to fix.",
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <a href="#main" className="skip-link no-print">
          Skip to content
        </a>
        <header className="site-chrome no-print sticky top-0 z-30 border-b border-line/80 bg-background/85 backdrop-blur-md">
          <div className="relative mx-auto flex h-[60px] max-w-6xl items-center justify-between gap-4 px-5">
            <Link href="/" aria-label="WhyThem home" className="-ml-1 inline-flex min-h-11 items-center gap-2 rounded-md px-1 font-semibold tracking-tight">
              <BrandMark />
              WhyThem
            </Link>
            {/* usePathname can suspend on dynamic routes; the fallback is the same nav without aria-current. */}
            <Suspense fallback={<NavBar current={null} />}>
              <SiteNav />
            </Suspense>
          </div>
        </header>
        <RefCapture />
        <ConsoleHello />
        {/* No Suspense here: static page content must be in the HTML itself, so crawlers that don't run JavaScript can read it.
            Pages that read request-time data wrap that part in their own Suspense. */}
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
