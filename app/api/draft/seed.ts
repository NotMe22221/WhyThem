import { normQuestion } from "@/lib/compare";

type Q = { text: string; intent: string };

/**
 * Questions for a Pro Report bought as a Snapshot upgrade (sprint contract 4): the Snapshot's own questions first, in
 * their original order and with their intents, then freshly prepared questions that aren't one of those (matched like
 * the before/after does, with normQuestion), up to the Pro count. So "since your Snapshot" compares on every question
 * the Snapshot asked, not on whatever the new set happens to share with it.
 *
 * The top-up fills each intent's shortfall against `mix` (the Pro intent mix, lib/pipeline/prompts intentMix) first, so
 * an upgrade gets the same balance of recommendation / comparison / pricing / problem / branded questions as a Pro
 * bought directly (the model returns its questions grouped by intent, so taking them in order would be mostly
 * recommendations). Any slots still open are then filled in order. Pure, unit-tested.
 */
export function seedUpgradePrompts<P extends Q>(snapshot: Q[], prepared: P[], n: number, mix?: Partial<Record<string, number>>): Q[] {
  const seen = new Set<string>();
  const fresh = (p: Q) => {
    const k = normQuestion(p.text);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  };
  const out: Q[] = [];
  for (const p of snapshot) {
    if (out.length >= n) break;
    if (fresh(p)) out.push({ text: p.text, intent: p.intent });
  }
  const extra = prepared.filter(fresh);
  const room = n - out.length;
  if (room <= 0 || !extra.length) return out;

  // How many more of each intent the Pro mix wants, given what the Snapshot already asks.
  const need = new Map<string, number>();
  for (const [intent, want] of Object.entries(mix ?? {})) need.set(intent, Math.max(0, (want ?? 0) - out.filter((p) => p.intent === intent).length));
  const take = new Set<number>();
  extra.forEach((p, i) => {
    const left = need.get(p.intent) ?? 0;
    if (take.size < room && left > 0) {
      take.add(i);
      need.set(p.intent, left - 1);
    }
  });
  for (let i = 0; i < extra.length && take.size < room; i++) take.add(i);
  // Appended in the prepared order, so the questions read as the model wrote them.
  extra.forEach((p, i) => take.has(i) && out.push({ text: p.text, intent: p.intent }));
  return out;
}
