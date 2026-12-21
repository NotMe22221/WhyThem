import "server-only";
import { getDb, schema } from "@/lib/db";

/** Single source of truth for unit prices (USD). Researched 2026-12-21 — VERIFY before launch. */
export const PRICES = {
  contextdevPerCredit: 0.002,
  dataforseoLlmLive: 0.004,
  dataforseoSerpLive: 0.002, // + $0.002 for async AI overview (refunded when absent)
  perplexity: { in: 0.25e-6, out: 2.5e-6, search: 0.0025 },
  anthropicHaiku: { in: 0.1e-6, out: 0.5e-6, search: 0.01 }, // Claude Haiku 5.5: $0.10 / $0.50 per 1M tokens (prompts ≤100K); web search $10 per 1K
  openaiMini: { in: 0.75e-6, out: 4.5e-6, search: 0.01 },
  openaiNano: { in: 0.2e-6, out: 1.25e-6 },
  geminiFlash: { in: 0.75e-6, out: 3.75e-6, in2027: 1.5e-6, out2027: 7.5e-6, grounding: 0.014 },
  serpapiPerSearch: 0.025,
  stripe: { pct: 0.029, fixedCents: 30 },
} as const;

export type Provider =
  | "contextdev"
  | "dataforseo"
  | "perplexity"
  | "anthropic"
  | "openai"
  | "google"
  | "serpapi"
  | "resend"
  | "other";

export async function logCost(entry: {
  reportId?: string | null;
  provider: Provider;
  operation: string;
  costUsd: number;
  units?: number;
  category?: "direct_product" | "marketing" | "fixed";
  note?: string;
}) {
  if (!entry.costUsd || entry.costUsd <= 0) return;
  try {
    const db = await getDb();
    await db.insert(schema.costLedger).values({
      reportId: entry.reportId ?? null,
      provider: entry.provider,
      operation: entry.operation,
      units: entry.units != null ? String(entry.units) : null,
      costUsd: entry.costUsd.toFixed(6),
      category: entry.category ?? "direct_product",
      note: entry.note,
    });
  } catch (e) {
    console.error("[cost ledger] failed", e);
  }
}

export function stripeFeeEstimateCents(amountCents: number) {
  return Math.round(amountCents * PRICES.stripe.pct + PRICES.stripe.fixedCents);
}
