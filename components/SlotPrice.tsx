import { getSlots } from "@/lib/slots";
import { dollars, slotLine, type LadderTier } from "@/lib/ladder";

/** The current slot price of a product, e.g. "$49". Server component; refreshed within minutes and on every payment. */
export async function Price({ tier }: { tier: LadderTier }) {
  const s = await getSlots();
  return <>{dollars(s[tier].priceCents)}</>;
}

/** "7 left at $49, then $79", only when it's true (never for a held or capped price). */
export async function SlotNote({ tier, className = "" }: { tier: LadderTier; className?: string }) {
  const s = await getSlots();
  const line = slotLine(s[tier]);
  return line ? <p className={className}>{line}</p> : null;
}

/** Homepage line: how slot pricing works, with the real numbers. */
export async function SlotBanner({ className = "" }: { className?: string }) {
  const s = await getSlots();
  const pro = s.pro;
  return (
    <p className={className}>
      <span className="badge-accent mr-2 align-[1px]">Early-buyer pricing</span>
      {pro.left != null && pro.nextCents != null
        ? `The Pro Report is ${dollars(pro.priceCents)} for the next ${pro.left} buyers, then ${dollars(pro.nextCents)}. The price rises $30 after every 10 sales.`
        : `The Pro Report is ${dollars(pro.priceCents)}. Prices rise $30 after every 10 sales.`}
    </p>
  );
}
