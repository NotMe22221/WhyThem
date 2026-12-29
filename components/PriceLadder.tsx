import { getLadder } from "@/lib/slots";
import { LADDER, ladderView, type LadderTier } from "@/lib/ladder";
import { LadderLine, LadderTrack } from "@/components/LadderTrack";

/**
 * Early-buyer price ladder with the real numbers: sales and earlier prices from paid orders (getLadder, cached for a few
 * minutes and refreshed after every payment), next prices from slotPrices. Server component.
 *
 * - variant "full": a stepped track per product, plus the one-line explainer (/pricing).
 * - variant "line": one product on one line (home hero, free-check result).
 */
export async function PriceLadder({ tiers = ["snapshot", "pro", "dfy"], variant = "full", className = "" }: { tiers?: LadderTier[]; variant?: "full" | "line"; className?: string }) {
  const { sold, history } = await getLadder();
  if (variant === "line") return <LadderLine v={ladderView(sold, tiers[0] ?? "pro", history)} className={className} />;
  return (
    <section aria-labelledby="ladder-h" className={`card p-5 sm:p-6 ${className}`}>
      <h2 id="ladder-h" className="text-base font-semibold">
        Early-buyer pricing
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        The price goes up ${LADDER.STEP_CENTS / 100} every {LADDER.PER_SLOT} reports sold, up to ${LADDER.MAX_CENTS / 100}. Counts are reports sold in real paid orders (including ones at a held price or
        with a code; a license counts as its number of reports), and each filled step shows its list price.
      </p>
      <div className={`mt-5 grid gap-6 ${tiers.length > 1 ? "md:grid-cols-3 md:gap-8" : ""}`}>
        {tiers.map((t) => (
          <LadderTrack key={t} v={ladderView(sold, t, history)} />
        ))}
      </div>
    </section>
  );
}
