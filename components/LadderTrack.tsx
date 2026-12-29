import { LADDER, dollars, ladderLine, stepPrice, type LadderTier, type LadderView } from "@/lib/ladder";

/*
 * The early-buyer price ladder, drawn from a LadderView (lib/ladder.ts). Plain components with no hooks or server-only
 * imports, so server pages (components/PriceLadder) and the client checkout can both render them. Every state is
 * written out in text (filled, now, next), never shown by colour alone.
 */

export const TIER_NAMES: Record<LadderTier, string> = { snapshot: "Snapshot", pro: "Pro Report", dfy: "Done-for-you" };

/** Why there's no "N left" line: at the cap, or a guard rail sets the price. */
export function heldReason(v: LadderView) {
  if (v.capped) return `At the $${LADDER.MAX_CENTS / 100} cap: this price won't go higher.`;
  if (v.tier === "snapshot") return `Held at ${dollars(v.priceCents)}: the Snapshot always costs at least $30 less than the Pro Report.`;
  if (v.tier === "dfy") return `Set at ${dollars(v.priceCents)}: done-for-you always costs at least $100 more than the Pro Report it includes.`;
  return `${dollars(v.priceCents)} now.`;
}

/** Ten small marks for the current step: taken slots, then the ones left. Decorative (the text says the same). */
function Slots({ left }: { left: number }) {
  const taken = LADDER.PER_SLOT - left;
  return (
    <span aria-hidden="true" className="mt-1 flex justify-center gap-[2px]">
      {Array.from({ length: LADDER.PER_SLOT }, (_, i) => (
        <span key={i} className={`h-1.5 w-1 rounded-[1px] ${i < taken ? "bg-stone-300" : "bg-accent"}`} />
      ))}
    </span>
  );
}

/**
 * One product's stepped track: earlier steps (filled, at their list price: a step counts every real paid order,
 * including held-price and code-discounted ones, so it doesn't claim everyone paid it), the current step, the next two.
 */
export function LadderTrack({ v, heading = true }: { v: LadderView; heading?: boolean }) {
  const name = TIER_NAMES[v.tier];
  const line = ladderLine(v);
  return (
    <div className="min-w-0">
      {heading && (
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-semibold">{name}</h3>
          <p className="text-sm tabular-nums text-muted">
            <span className="font-semibold text-foreground">{dollars(v.priceCents)}</span> now
          </p>
        </div>
      )}
      <ol className="mt-2 flex gap-1.5" aria-label={`${name} price steps`}>
        {v.moreEarlier > 0 && (
          <li className="flex w-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface-muted text-xs text-muted">
            <span aria-hidden="true">…</span>
            <span className="sr-only">
              {v.moreEarlier} earlier {v.moreEarlier === 1 ? "step" : "steps"} filled
            </span>
          </li>
        )}
        {v.earlier.map((s) => (
          <li key={s.index} className="min-w-0 flex-1 rounded-md border border-line bg-surface-muted px-1 py-1.5 text-center">
            <span className="block text-[13px] font-medium tabular-nums text-muted">{stepPrice(s)}</span>
            <span className="block text-[11px] leading-4 text-muted">
              <span className="sr-only">list price, step </span>filled
            </span>
          </li>
        ))}
        <li aria-current="step" className="min-w-0 flex-[1.4] rounded-md border border-foreground bg-white px-1 py-1.5 text-center ring-1 ring-foreground">
          <span className="block text-[13px] font-semibold tabular-nums">{dollars(v.priceCents)}</span>
          <span className="block text-[11px] leading-4 font-medium text-accent-ink">{v.left != null ? `${v.left} of ${LADDER.PER_SLOT} left` : "now"}</span>
          {v.left != null && <Slots left={v.left} />}
        </li>
        {v.next.map((p, i) => (
          <li key={p} className="min-w-0 flex-1 rounded-md border border-dashed border-line-strong px-1 py-1.5 text-center">
            <span className="block text-[13px] tabular-nums text-muted">{dollars(p)}</span>
            <span className="block text-[11px] leading-4 text-muted">{i === 0 ? "next" : "after"}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[13px] leading-snug text-muted">{line ? `${line}.` : heldReason(v)}</p>
    </div>
  );
}

/** One line for tight spots (home hero, free-check result, checkout): "Pro Report: 7 of 10 left at $49, then $79, then $109." */
export function LadderLine({ v, className = "", explain = true, badge = true }: { v: LadderView; className?: string; explain?: boolean; badge?: boolean }) {
  const line = ladderLine(v);
  return (
    <p className={className}>
      {badge && <span className="badge-accent mr-2 align-[1px]">Early-buyer pricing</span>}
      {line ? (
        <>
          <span className="font-medium text-foreground">{TIER_NAMES[v.tier]}:</span> {line}.
        </>
      ) : (
        <>
          <span className="font-medium text-foreground">{TIER_NAMES[v.tier]}:</span> {heldReason(v)}
        </>
      )}
      {explain && <> The price goes up ${LADDER.STEP_CENTS / 100} every {LADDER.PER_SLOT} reports sold. Counts are reports sold in real paid orders (a license counts as its number of reports).</>}
    </p>
  );
}
