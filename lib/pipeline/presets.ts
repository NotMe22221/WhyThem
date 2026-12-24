import type { EngineId } from "@/lib/engines/types";

export type ReportKind = "teaser" | "snapshot" | "pro" | "leaderboard";

export type Preset = {
  promptCount: number;
  runs: Partial<Record<EngineId, number>>;
  competitorLimit: number;
  deepSite: boolean;
  outreachScrapes: number;
  factAudit: boolean;
  fixkit: boolean;
  llmExtraction: boolean;
  budgetUsd: number;
};

export const PRESETS: Record<ReportKind, Preset> = {
  teaser: {
    promptCount: 5,
    runs: { chatgpt_app: 1, perplexity_api: 1 },
    competitorLimit: 6,
    deepSite: false,
    outreachScrapes: 0,
    factAudit: false,
    fixkit: false,
    llmExtraction: false,
    budgetUsd: 0.3,
  },
  snapshot: {
    promptCount: 30,
    runs: { chatgpt_app: 2, gemini_app: 2, perplexity_api: 1, claude_api: 1, google_aio: 1 },
    competitorLimit: 8,
    deepSite: true,
    outreachScrapes: 5,
    factAudit: false,
    fixkit: false,
    llmExtraction: true,
    budgetUsd: 2.5,
  },
  pro: {
    promptCount: 50,
    runs: { chatgpt_app: 3, gemini_app: 3, perplexity_api: 3, claude_api: 1, google_aio: 1, web_answer: 1 },
    competitorLimit: 10,
    deepSite: true,
    outreachScrapes: 12,
    factAudit: true,
    fixkit: true,
    llmExtraction: true,
    budgetUsd: 6,
  },
  leaderboard: {
    promptCount: 20,
    runs: { chatgpt_app: 3, gemini_app: 3, perplexity_api: 3, claude_api: 1, google_aio: 1 },
    competitorLimit: 20,
    deepSite: false,
    outreachScrapes: 0,
    factAudit: false,
    fixkit: false,
    llmExtraction: true,
    budgetUsd: 5,
  },
};

/** Context.dev web answers run only on the first N recommendation prompts (cost cap). */
export const WEB_ANSWER_MAX_PROMPTS = 10;

export const TIERS = {
  snapshot: { name: "Snapshot", priceCents: 4900, kind: "snapshot" as const },
  pro: { name: "Pro Report", priceCents: 14900, kind: "pro" as const },
  agency3: { name: "Agency starter (3 reports)", priceCents: 12900, credits: 3 },
  agency10: { name: "Agency 10-pack", priceCents: 39900, credits: 10 },
  agency25: { name: "Agency 25-pack", priceCents: 99900, credits: 25 },
  rerun: { name: "Re-run (day 7–60)", priceCents: 3900 },
  /** Done-for-you: the Pro Report plus hands-on implementation, delivered within 7 days. */
  dfy: { name: "Done-for-you", priceCents: 49000, kind: "pro" as const },
} as const;
export type TierId = keyof typeof TIERS;

/** Progress line while the engines run: questions, engines and answers are three different numbers. */
export function runningMessage(questions: number, engines: number, answers: number) {
  return `Asking ${questions} question${questions === 1 ? "" : "s"} on ${engines} engine${engines === 1 ? "" : "s"} (${answers} answer${answers === 1 ? "" : "s"} in total)…`;
}

/**
 * When a Pro fix kit that failed at completion is retried (from the stored report data): 3 retries, about 20 minutes,
 * 2 hours and 6 hours after the report completed. After the last one fails, a human is alerted.
 */
export const FIXKIT_RETRY_AFTER_MIN = [20, 120, 360] as const;
export const FIXKIT_MAX_RETRIES = FIXKIT_RETRY_AFTER_MIN.length;

export function fixkitRetryDue(retriesDone: number, completedAt: Date | null, now: Date) {
  if (retriesDone >= FIXKIT_MAX_RETRIES) return false;
  if (!completedAt) return true;
  return now.getTime() - completedAt.getTime() >= FIXKIT_RETRY_AFTER_MIN[retriesDone] * 60_000;
}
