import type { Metadata } from "next";
import { io } from "next/cache";
import { getReport, reportAccess } from "@/lib/reports";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

type WhiteLabel = { agencyName?: string; logoUrl?: string } | null | undefined;

/** Neutral favicon for white-label pages with no agency logo (no WhyThem mark). */
export const WL_ICON = "/wl-icon.png";

const httpUrl = (u: string | undefined) => (u && /^https?:\/\//i.test(u) ? u : null);

/**
 * Head tags for a white-label page: nothing from WhyThem in the title, link preview or icons.
 * "Free" is dropped from the quick check's name: on an agency's link it's the agency's check, not our free tool.
 * Pure, so it is unit-tested (tests/meta-whitelabel.test.ts).
 */
export function whiteLabelMeta(o: { brand: string; what: string; wl: NonNullable<WhiteLabel>; image?: string | null }): Metadata {
  const agency = o.wl.agencyName?.trim() || null;
  const what = o.what.replace(/^free /i, "");
  const title = `${o.brand}: ${what}${agency ? `, prepared by ${agency}` : ""}`;
  const description = agency
    ? `What ChatGPT, Perplexity and other AI assistants say about ${o.brand} when buyers ask, and who they recommend instead. Prepared by ${agency}.`
    : `What ChatGPT, Perplexity and other AI assistants say about ${o.brand} when buyers ask, and who they recommend instead.`;
  const icon = httpUrl(o.wl.logoUrl) ?? WL_ICON;
  const images = o.image ? [{ url: o.image, width: 1200, height: 630, alt: title }] : [];
  return {
    title: { absolute: title },
    description,
    openGraph: { type: "website", title, description, ...(agency ? { siteName: agency } : {}), images },
    twitter: { card: images.length ? "summary_large_image" : "summary", title, description, images },
    icons: { icon: [{ url: icon }], shortcut: [{ url: icon }], apple: [{ url: icon }] },
    // The root manifest is WhyThem's (name, icons); a client page doesn't need one.
    manifest: null,
  };
}

/**
 * Unique, private page titles for report links ("<Brand>: AI visibility report"). Never indexed.
 * The brand is only shown to someone holding one of the link's tokens (owner ?t= or read-only ?s=).
 * White-label pages carry the client's brand and the agency's name, never WhyThem (whiteLabelMeta).
 */
export async function privateTitle(props: Props, what: string): Promise<Metadata> {
  const robots = { index: false, follow: false };
  await io();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const t = typeof sp.t === "string" ? sp.t : null;
  const s = typeof sp.s === "string" ? sp.s : null;
  const r = await getReport(id).catch(() => null);
  if (!r || !reportAccess(r, t, s)) return { title: what.charAt(0).toUpperCase() + what.slice(1), robots };
  const brand = (r.metrics as { site?: { brandName?: string } } | null)?.site?.brandName ?? r.domain;
  const wl = r.whiteLabel as WhiteLabel;
  if (wl) {
    // The agency share card (app/t/[id]/opengraph-image.tsx) draws any finished report, so /r and /p links get it too.
    const image = r.status === "complete" && r.metrics ? `/t/${r.id}/opengraph-image` : null;
    return { ...whiteLabelMeta({ brand, what, wl, image }), robots };
  }
  return { title: `${brand}: ${what}`, robots };
}
