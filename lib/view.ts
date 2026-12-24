/** Types for rendering stored report data (shared by teaser/report pages). */
import type { Metrics } from "@/lib/analysis/scoring";
import type { CompetitorPage, Fix, OutreachTarget } from "@/lib/analysis/recommendations";
import type { FixKit, FactError, UnconfirmedClaim } from "@/lib/pipeline/writer";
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
  /**
   * Competitor and vendor pages AI cites (study them, don't pitch them), at most 10. Stored by the pipeline since
   * Dec 2026; toView derives it for older reports, so a view always has it.
   */
  competitorPages?: CompetitorPage[];
  /** Claims AI made that the site doesn't confirm or contradict ("state it on your site if true"), at most 8. */
  unconfirmedClaims?: UnconfirmedClaim[];
  /** Pro fix kit couldn't be written at completion; the resume schedule is retrying it (cleared on success or after the last retry). */
  fixkitPending?: boolean;
  /** Fix kit retries done so far (internal). */
  fixkitAttempts?: number;
  /**
   * Every automatic retry failed (fixkitPending is then cleared): the report says the kit couldn't be drafted and to ask
   * for it; the owner was alerted with the step to queue it again.
   */
  fixkitFailed?: boolean;
};

export type { CompetitorPage, OutreachTarget, FactError, UnconfirmedClaim };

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
