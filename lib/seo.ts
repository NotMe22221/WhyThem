import type { Metadata } from "next";
import { appUrl } from "@/lib/env";
import { LAUNCH, PRO_LIST_CENTS } from "@/lib/pricing";
import { TIERS } from "@/lib/pipeline/presets";

/** Absolute site origin (www.whythem.dev in production). Canonicals and JSON-LD resolve against it. */
export const SITE_URL = appUrl;
export const abs = (path: string) => `${SITE_URL}${path === "/" ? "/" : path}`;

/** One sentence used everywhere the product describes itself (pages, JSON-LD, llms.txt, directories). */
export const ONE_LINER =
  "WhyThem is an independent AI search visibility tool: it asks ChatGPT, Perplexity, Gemini, Claude and Google AI Overviews the questions a company's buyers ask, live with web search on, and shows which brands they recommend instead, which pages they cite, and what to fix.";
export const INDEPENDENCE = "Independent tool, not affiliated with OpenAI, Google, Anthropic, Perplexity or any other AI provider.";
export const LAUNCHED = "2026-12";

/**
 * Per-page metadata: unique title and description, a self-referencing canonical, and matching Open Graph / X cards.
 * Never set openGraph.images here: that would override app/opengraph-image.tsx.
 */
export function pageMeta(o: { title: string; absoluteTitle?: boolean; description: string; path: string; noindex?: boolean }): Metadata {
  return {
    title: o.absoluteTitle ? { absolute: o.title } : o.title,
    description: o.description,
    alternates: { canonical: o.path },
    openGraph: { type: "website", siteName: "WhyThem", title: o.title, description: o.description, url: o.path, locale: "en_US" },
    twitter: { card: "summary_large_image", title: o.title, description: o.description },
    ...(o.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

export const ORG_ID = `${SITE_URL}/#organization`;
export function organizationLd(email?: string | null) {
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: "WhyThem",
    url: abs("/"),
    logo: { "@type": "ImageObject", url: abs("/logo-512.png"), width: 512, height: 512 },
    description: `${ONE_LINER} ${INDEPENDENCE}`,
    foundingDate: LAUNCHED,
    ...(email ? { email, contactPoint: { "@type": "ContactPoint", contactType: "customer support", email, availableLanguage: "en" } } : {}),
  };
}

/** Offers generated from the real price constants, so structured data can never disagree with checkout. */
export function offersLd(now: number) {
  const launch = now < LAUNCH.endsAt;
  const offer = (name: string, cents: number, extra: Record<string, unknown> = {}) => ({
    "@type": "Offer",
    name,
    price: (cents / 100).toFixed(2),
    priceCurrency: "USD",
    availability: "https://schema.org/InStock",
    url: abs("/pricing"),
    ...extra,
  });
  return [
    offer("Free AI visibility check", 0),
    offer(TIERS.snapshot.name, TIERS.snapshot.priceCents),
    launch
      ? offer(`${TIERS.pro.name} (launch price)`, LAUNCH.proCents, { priceValidUntil: new Date(LAUNCH.endsAt).toISOString().slice(0, 10) })
      : offer(TIERS.pro.name, PRO_LIST_CENTS),
    offer("Done-for-you", TIERS.dfy.priceCents),
    offer(TIERS.agency3.name, TIERS.agency3.priceCents),
    offer(TIERS.agency10.name, TIERS.agency10.priceCents),
    offer(TIERS.agency25.name, TIERS.agency25.priceCents),
  ];
}

export function faqLd(items: [string, string][]) {
  return { "@type": "FAQPage", mainEntity: items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
}

export function breadcrumbLd(items: [string, string][]) {
  return { "@type": "BreadcrumbList", itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(path) })) };
}
