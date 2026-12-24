import { ENGINE_LABELS, type EngineId } from "@/lib/engines/types";
import type { EngineMetrics } from "./scoring";

const labelOf = (e: string) => ENGINE_LABELS[e as EngineId]?.label ?? e;

/** Same rule as computeMetrics' "usable": available, with at least one real answer. */
export function isUsable(e: EngineMetrics) {
  return e.available && e.answers > 0;
}

/**
 * Splits engines into the ones that produced answers (with their mention rate) and the ones that
 * didn't. An engine with no answers must never be described as "0%": that would read as "AI never
 * mentions you" when we simply have no data for it.
 */
export function engineCoverage(engines: Record<string, EngineMetrics>) {
  const all = Object.values(engines);
  const usable = all.filter(isUsable);
  return {
    mentionRates: Object.fromEntries(usable.map((e) => [labelOf(e.engine), `${Math.round(e.mentionRate * 100)}%`])),
    // Failed (errors) vs. answered with nothing (e.g. Google showed no AI Overview for any question).
    unavailable: all.filter((e) => !e.available).map((e) => labelOf(e.engine)),
    noAnswer: all.filter((e) => e.available && e.answers === 0).map((e) => labelOf(e.engine)),
  };
}

function list(names: string[]) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Deterministic sentence appended to every summary when an engine has no data. Empty when all engines answered. */
export function coverageSentence(engines: Record<string, EngineMetrics>) {
  const { unavailable, noAnswer } = engineCoverage(engines);
  const parts: string[] = [];
  if (unavailable.length) {
    parts.push(`${list(unavailable)} ${unavailable.length === 1 ? "was" : "were"} unavailable during this run, so ${unavailable.length === 1 ? "it is" : "they are"} not counted in these numbers.`);
  }
  if (noAnswer.length) {
    parts.push(`${list(noAnswer)} returned no answer for these questions, so ${noAnswer.length === 1 ? "it is" : "they are"} not counted in these numbers.`);
  }
  return parts.join(" ");
}

/** Appends the coverage sentence to a summary unless it's already there. */
export function withCoverage(summary: string, engines: Record<string, EngineMetrics>) {
  const s = coverageSentence(engines);
  if (!s || summary.includes(s)) return summary;
  return `${summary.trim()} ${s}`;
}
