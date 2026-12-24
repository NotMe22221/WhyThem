import type { Metrics } from "./scoring";
import type { Fix } from "./recommendations";

/**
 * Plan task #1 (sprint contract 6): the first 30-day fix, else the first fix. The action plan, the report's "Start here"
 * block and the summary's "Start with:" sentence all start from this one fix.
 */
export function firstPlanFix<F extends { phase?: number }>(fixes: F[]): F | undefined {
  return fixes.find((f) => f.phase === 30) ?? fixes[0];
}

/**
 * The deterministic executive summary: the writer's fallback when the model call fails, and the view-time fallback when
 * a stored summary can't be brought in line with cleaned data without breaking a sentence. Pure.
 */
export function templateSummary(brandName: string, m: Pick<Metrics, "brands" | "overall">, fixes: (Pick<Fix, "title"> & { phase?: number })[], outreachCount: number) {
  const top = m.brands.filter((b) => !b.isTarget)[0];
  const me = m.brands.find((b) => b.isTarget);
  const ratio = top && me && me.sov > 0 ? top.sov / me.sov : null;
  const headline = top
    ? ratio && ratio >= 1.5
      ? `AI recommends ${top.name} ${ratio.toFixed(ratio >= 10 ? 0 : 1)}× more often than you`
      : me && me.sov >= top.sov
        ? `${brandName} leads AI recommendations in its category`
        : `AI mostly recommends ${top.name} instead of ${brandName}`
    : `How AI assistants see ${brandName}`;
  const first = firstPlanFix(fixes);
  const summary = `Across ${m.overall.answersTotal} AI answers to ${m.overall.promptsTotal} buyer questions, ${brandName} was mentioned in ${Math.round(m.overall.mentionRate * 100)}% of answers and won ${m.overall.promptsWon} question${m.overall.promptsWon === 1 ? "" : "s"}. ${top ? `${top.name} took ${Math.round(top.sov * 100)}% share of voice versus your ${Math.round((me?.sov ?? 0) * 100)}%.` : ""} We found ${outreachCount} frequently cited page${outreachCount === 1 ? "" : "s"} that mention competitors but not you. ${first ? `Start with: ${first.title.charAt(0).toLowerCase() + first.title.slice(1)}.` : ""}`;
  return { headline, summary: summary.replace(/\s+/g, " ").trim() };
}
