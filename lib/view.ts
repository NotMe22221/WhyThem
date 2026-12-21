/** Types for rendering stored report data (shared by teaser/report pages). */
import type { Metrics } from "@/lib/analysis/scoring";
import type { Fix, OutreachTarget } from "@/lib/analysis/recommendations";
import type { FixKit, FactError } from "@/lib/pipeline/writer";
import type { QuoteSet } from "@/lib/pipeline/runner";
import type { TechCheck } from "@/lib/pipeline/site";

export type PromptRow = {
  id: string;
  text: string;
  intent: string;
  winner: string | null;
  winnerIsTarget: boolean;
  perEngine: Record<string, { mentioned: number; total: number; noResult: number }>;
};

export type StoredMetrics = Metrics & {
  prompts: PromptRow[];
  quotes: QuoteSet;
  factErrors: FactError[];
  outreach: OutreachTarget[];
  site: {
    brandName: string;
    logo?: string;
    primaryColor?: string;
    category: string;
    oneLiner?: string;
    urlInventory: Record<string, boolean | number>;
    pages: { url: string; title?: string; words: number; jsonLdTypes: string[]; stats: number }[];
    usedContextDev: boolean;
  };
  engineVia: Record<string, string>;
};

export type ViewReport = {
  id: string;
  kind: string;
  domain: string;
  demo: boolean;
  score: number;
  createdAt: Date;
  completedAt: Date | null;
  metrics: StoredMetrics;
  fixes: Fix[];
  fixkit: FixKit | null;
  planState: Record<string, boolean>;
  tech: TechCheck[];
  summary: { headline: string; summary: string };
  whiteLabel: { agencyName?: string; logoUrl?: string; primaryColor?: string; bookingUrl?: string; contactEmail?: string; showPoweredBy?: boolean } | null;
  competitors: { key: string; name: string; domain: string; logo?: string; discovered?: boolean }[];
};

export const pct = (x: number | null | undefined, digits = 0) => (x == null ? "—" : `${(x * 100).toFixed(digits)}%`);
