import { normQuestion } from "@/lib/compare";

type Q = { text: string; intent: string };

/**
 * Questions for a Pro Report bought as a Snapshot upgrade (sprint contract 4): the Snapshot's own questions first, in
 * their original order and with their intents, then the freshly prepared questions that aren't one of those (matched
 * like the before/after does, with normQuestion), up to the Pro count. So "since your Snapshot" compares on every
 * question the Snapshot asked, not on whatever the new set happens to share with it. Pure, unit-tested.
 */
export function seedUpgradePrompts<P extends Q>(snapshot: Q[], prepared: P[], n: number): Q[] {
  const seen = new Set<string>();
  const out: Q[] = [];
  for (const p of [...snapshot, ...prepared]) {
    if (out.length >= n) break;
    const k = normQuestion(p.text);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({ text: p.text, intent: p.intent });
  }
  return out;
}
