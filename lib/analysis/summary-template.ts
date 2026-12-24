import type { Metrics } from "./scoring";
import type { Fix } from "./recommendations";

/**
 * The deterministic executive summary: the writer's fallback when the model call fails, and the view-time fallback when
 * a stored summary can't be brought in line with cleaned data without breaking a sentence. Pure.
 */
export function templateSummary(brandName: string, m: Pick<Metrics, "brands" | "overall">, fixes: Pick<Fix, "title">[], outreachCount: number) {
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
  const summary = `Across ${m.overall.answersTotal} AI answers to ${m.overall.promptsTotal} buyer questions, ${brandName} was mentioned in ${Math.round(m.overall.mentionRate * 100)}% of answers and won ${m.overall.promptsWon} question${m.overall.promptsWon === 1 ? "" : "s"}. ${top ? `${top.name} took ${Math.round(top.sov * 100)}% share of voice versus your ${Math.round((me?.sov ?? 0) * 100)}%.` : ""} We found ${outreachCount} frequently cited page${outreachCount === 1 ? "" : "s"} that mention competitors but not you. ${fixes[0] ? `Start with: ${fixes[0].title.charAt(0).toLowerCase() + fixes[0].title.slice(1)}.` : ""}`;
  return { headline, summary: summary.replace(/\s+/g, " ").trim() };
}
