import type { Metadata } from "next";
import { io } from "next/cache";
import { getReport, tokenOk } from "@/lib/reports";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Unique, private page titles for report links ("<Brand>: AI visibility report"). Never indexed.
 * The brand is only shown to someone holding the link's token; white-label pages drop the "· WhyThem" suffix.
 */
export async function privateTitle(props: Props, what: string): Promise<Metadata> {
  const robots = { index: false, follow: false };
  await io();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const t = typeof sp.t === "string" ? sp.t : null;
  const r = await getReport(id).catch(() => null);
  if (!r || !tokenOk(r.accessToken, t)) return { title: what.charAt(0).toUpperCase() + what.slice(1), robots };
  const brand = (r.metrics as { site?: { brandName?: string } } | null)?.site?.brandName ?? r.domain;
  const title = `${brand}: ${what}`;
  return { title: r.whiteLabel ? { absolute: title } : title, robots };
}
