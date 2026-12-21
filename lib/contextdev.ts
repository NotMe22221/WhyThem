import "server-only";
import { env, has } from "@/lib/env";
import { fetchJson, withSlot } from "@/lib/http";
import { logCost, PRICES } from "@/lib/costs";

/**
 * Thin Context.dev client (https://docs.context.dev). Every call:
 *  - respects a concurrency slot (keep ≤ plan limit; PAYG = 20, free = 2),
 *  - logs credits consumed into the cost ledger,
 *  - never throws (returns null on failure).
 * IMPORTANT: turn OFF Burst Mode in the Context.dev dashboard (it charges 2× above the limit).
 */
const BASE = "https://api.context.dev/v1";
const MAX_CONCURRENCY = 8;

type Ctx = { reportId?: string | null };

async function call<T>(
  method: "GET" | "POST",
  path: string,
  body: unknown,
  ctx: Ctx,
  fallbackCredits: number,
  op: string,
): Promise<T | null> {
  if (!has.contextdev) return null;
  return withSlot("contextdev", MAX_CONCURRENCY, async () => {
    const res = await fetchJson<T & { key_metadata?: { credits_consumed?: number } }>(`${BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${env.CONTEXT_DEV_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: method === "POST" ? JSON.stringify(body) : undefined,
      timeoutMs: 60_000,
    });
    if (!res.ok || !res.data) {
      if (res.status === 402) console.error("[context.dev] USAGE_EXCEEDED — top up credits!");
      else console.warn(`[context.dev] ${op} failed`, res.error);
      return null;
    }
    const headerCredits = Number(res.headers?.get("x-credits-used"));
    const credits =
      res.data.key_metadata?.credits_consumed ?? (Number.isFinite(headerCredits) && headerCredits > 0 ? headerCredits : fallbackCredits);
    await logCost({
      reportId: ctx.reportId,
      provider: "contextdev",
      operation: op,
      units: credits,
      costUsd: credits * PRICES.contextdevPerCredit,
    });
    return res.data as T;
  });
}

export type ContextBrand = {
  name?: string;
  description?: string;
  slogan?: string;
  logo?: { light?: string; dark?: string } | string;
  icon?: string;
  favicon?: string;
  logos?: { url?: string; mode?: string; type?: string }[];
  colors?: { primary?: string; background?: string; text?: string; palette?: string[] } | { hex?: string }[];
  industries?: (string | { industry?: string; name?: string })[];
  links?: Record<string, string>;
  address?: Record<string, string> | string;
  employees?: number | string;
  socials?: unknown;
};

export async function brandByDomain(domain: string, ctx: Ctx = {}): Promise<ContextBrand | null> {
  const r = await call<{ brand?: ContextBrand }>("POST", "/brand", { type: "by_domain", domain }, ctx, 10, "brand");
  return r?.brand ?? null;
}

export function brandLogo(b: ContextBrand | null | undefined): string | undefined {
  if (!b) return undefined;
  if (typeof b.logo === "string") return b.logo;
  return b.logo?.light ?? b.logos?.[0]?.url ?? b.icon ?? b.favicon ?? undefined;
}

export function brandPrimaryColor(b: ContextBrand | null | undefined): string | undefined {
  if (!b?.colors) return undefined;
  if (Array.isArray(b.colors)) return b.colors[0]?.hex;
  return b.colors.primary ?? b.colors.palette?.[0];
}

export function brandIndustries(b: ContextBrand | null | undefined): string[] {
  return (b?.industries ?? [])
    .map((i) => (typeof i === "string" ? i : (i.industry ?? i.name ?? "")))
    .filter(Boolean);
}

export async function mapUrls(domain: string, ctx: Ctx = {}): Promise<{ url: string; title?: string }[]> {
  if (!has.contextdev) return [];
  const qs = new URLSearchParams({ domain, maxLinks: "200" });
  const r = await call<{ urls?: { url: string; title?: string }[] }>("GET", `/web/urls?${qs}`, null, ctx, 1, "map");
  return r?.urls ?? [];
}

export type ScrapeResult = {
  url: string;
  markdown: string;
  metadata: {
    title?: string;
    description?: string;
    canonicalUrl?: string;
    robots?: string;
    language?: string;
    headings?: { level?: number; tag?: string; text?: string }[];
    jsonLd?: unknown[];
    openGraph?: Record<string, unknown>;
  };
};

export async function scrape(url: string, ctx: Ctx = {}): Promise<ScrapeResult | null> {
  const r = await call<{
    markdown?: { success?: boolean; data?: string };
    metadata?: ScrapeResult["metadata"];
  }>("POST", "/web/scrape", { url, formats: { markdown: true }, sharedParams: { mainContentOnly: true } }, ctx, 1, "scrape");
  if (!r || r.markdown?.success === false) return null;
  return { url, markdown: r.markdown?.data ?? "", metadata: r.metadata ?? {} };
}

export type SearchResult = {
  url: string;
  title?: string;
  description?: string;
  entities?: { type?: string; company?: { name?: string; domain?: string; description?: string } }[];
  company?: { name?: string; domain?: string; description?: string };
};

export async function search(
  query: string,
  index: "web" | "companies" | "news",
  limit = 10,
  ctx: Ctx = {},
): Promise<SearchResult[]> {
  const body: Record<string, unknown> = { query: query.slice(0, 480), limit, index: { id: index } };
  if (index === "companies") body.index = { id: "companies", mode: "fast" };
  const r = await call<{ results?: SearchResult[] }>("POST", "/search", body, ctx, index === "companies" ? 2 : 1, `search_${index}`);
  return r?.results ?? [];
}

export type AnswerResult = {
  json_content?: { answer?: string; recommended?: { name: string; domain?: string; reason?: string }[] };
  sources?: ({ url?: string; title?: string } | string)[];
};

export async function webAnswer(task: string, ctx: Ctx = {}): Promise<AnswerResult | null> {
  return call<AnswerResult>(
    "POST",
    "/web/answers",
    {
      task: task.slice(0, 1900),
      mode: "fast",
      json_format: { answer: "string", recommended: [{ name: "string", domain: "string", reason: "string" }] },
      timeoutOpts: { milliseconds: 30_000, behavior: "return-partial" },
    },
    ctx,
    10,
    "answers_fast",
  );
}

export async function usage(): Promise<unknown> {
  if (!has.contextdev) return null;
  const r = await fetchJson(`${BASE}/org/usage`, {
    headers: { Authorization: `Bearer ${env.CONTEXT_DEV_API_KEY}` },
    timeoutMs: 15_000,
    retries: 0,
  });
  return r.data;
}
