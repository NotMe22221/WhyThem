/**
 * Prices. Snapshot, Pro Report and done-for-you use slot pricing (see lib/ladder.ts: start low, +$30 after every
 * 10 real sales, up to $500). Live prices come from lib/slots.ts (server) so checkout and every page agree.
 */
export { dollars, LADDER, START_SLOTS, slotLine, slotPrices } from "@/lib/ladder";
export type { LadderTier, Slots, TierSlots } from "@/lib/ladder";
