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
import { PRODUCT_HUNT_URL, phHeadScript } from "@/lib/site";
import { LaunchBar } from "@/components/marketing/LaunchBar";
import { getLaunchDeal, promo } from "@/lib/promos";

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

/**
 * White-label first paint. The header and footer are in the static shell of every page, and a white-label report hides
 * them with a <style> that only arrives with the streamed report. So on report links (/r, /t, /p: private, possibly an
 * agency's) the chrome is kept invisible while the page's content is still streaming (a pending Suspense boundary in
 * <main>). A white-label report's style has arrived by the time that boundary resolves; any other report shows the
 * chrome again then. Runs before the body paints; without JavaScript or :has() support nothing is hidden.
 * Tested in tests/meta-whitelabel.test.ts.
 */
const PRIVATE_SHELL_SCRIPT = `if(/^\\/(r|t|p)\\//.test(location.pathname))document.documentElement.setAttribute("data-priv","")`;
const PRIVATE_SHELL_CSS = `html[data-priv] body:has(main template[id^="B:"]) .site-chrome{visibility:hidden}`;

/**
 * Compact app chrome on phones. Report, plan, checkout, referral and report-link pages are where buyers read and pay,
 * so on small screens the header there is the logo plus one action, and the footer is the legal links (globals.css,
 * "App chrome"). Set before first paint so nothing jumps: data-app="checkout" (no action, "Secure checkout by Stripe"),
 * "owner" (a report or plan opened with its owner link ?t=: no action), "guest" (everyone else: "Free check").
 */
const APP_CHROME_SCRIPT = `(function(){var m=location.pathname.match(/^\\/(r|p|checkout|refer|reports)(\\/|$)/);if(m)document.documentElement.setAttribute("data-app",m[1]==="checkout"?"checkout":m[1]==="refer"||((m[1]==="r"||m[1]==="p")&&/[?&]t=/.test(location.search))?"owner":"guest")})()`;

/** The launch bar, with the launch deal only while Stripe really accepts the code (cached for a few minutes). */
async function LaunchBarWithDeal({ url }: { url: string }) {
  return <LaunchBar url={url} deal={await getLaunchDeal()} />;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the head script may add data-priv to <html> before React hydrates.
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PRIVATE_SHELL_SCRIPT }} />
        <style dangerouslySetInnerHTML={{ __html: PRIVATE_SHELL_CSS }} />
        <script dangerouslySetInnerHTML={{ __html: APP_CHROME_SCRIPT }} />
        {PRODUCT_HUNT_URL && <script dangerouslySetInnerHTML={{ __html: phHeadScript() }} />}
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <a href="#main" className="skip-link no-print">
          Skip to content
        </a>
        {PRODUCT_HUNT_URL && <LaunchBarWithDeal url={PRODUCT_HUNT_URL} />}
        <header className="site-chrome site-header no-print sticky top-0 z-30 border-b border-line/80 bg-background/85 backdrop-blur-md">
          <div className="site-header-bar relative mx-auto flex h-[60px] max-w-6xl items-center justify-between gap-4 px-5">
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
        <ConsoleHello code={promo("FOUNDTHEM10").code} />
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
