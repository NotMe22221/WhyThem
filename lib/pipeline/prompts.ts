import "server-only";
import { z } from "zod";
import { structured } from "@/lib/llm";
import type { BrandProfile, Competitor } from "./site";
import { isMass, isPlural, uniq, withArticle } from "@/lib/analysis/grammar";

export type Intent = "recommendation" | "comparison" | "pricing" | "problem" | "branded";
export type GeneratedPrompt = { text: string; intent: Intent };

const Schema = z.object({
  prompts: z.array(z.object({ text: z.string(), intent: z.enum(["recommendation", "comparison", "pricing", "problem", "branded"]) })),
});

export function intentMix(n: number, neutral = false) {
  // Category leaderboards: no brand is named, so no brand gets a head start.
  if (neutral) {
    const rec = Math.round(n * 0.6);
    const prob = Math.round(n * 0.25);
    return { recommendation: rec, comparison: 0, pricing: n - rec - prob, problem: prob, branded: 0 };
  }
  if (n <= 5) return { recommendation: n - 1, comparison: 1, pricing: 0, problem: 0, branded: 0 };
  const rec = Math.round(n * 0.4);
  const comp = Math.round(n * 0.2);
  const price = Math.round(n * 0.15);
  const brand = Math.max(1, Math.round(n * 0.1));
  return { recommendation: rec, comparison: comp, pricing: price, problem: n - rec - comp - price - brand, branded: brand };
}

export async function generatePrompts(
  profile: BrandProfile,
  competitors: Competitor[],
  n: number,
  reportId: string,
  opts: { neutral?: boolean } = {},
): Promise<GeneratedPrompt[]> {
  const neutral = !!opts.neutral;
  const mix = intentMix(n, neutral);
  const out = await structured({
    schema: Schema,
    name: "buyer_prompts",
    reportId,
    system:
      "You write the exact questions real buyers type into ChatGPT, Perplexity, Gemini or Claude when looking for a product or service in a category. They are natural, specific, sometimes informal, 6–20 words. They describe a need, constraint, budget, team size, industry, or comparison. They do NOT mention the target brand, except in the 'branded' intent. Every question must be one where an assistant would naturally name specific companies or products.",
    user: `${neutral ? `Neutral category study: questions must name NO company or product at all.\n` : ""}Target: ${neutral ? "(none — category study)" : `${profile.brandName} — ${profile.oneLiner}`}
Category: ${profile.category}; subcategories: ${profile.subcategories.join(", ")}
ICPs: ${profile.icps.join("; ")}
Use cases: ${profile.useCases.join("; ")}
Competitors: ${competitors.map((c) => c.name).join(", ")}
Local business: ${profile.isLocalBusiness} (service area: ${profile.serviceArea ?? "n/a"})
Generate exactly ${n} prompts with this intent mix:
- recommendation: ${mix.recommendation} ("best/top X for Y", "what X should a Z use", "recommend a X that does Y")
- comparison: ${mix.comparison} ("A vs B for Y", "alternatives to <competitor>") — use competitor names, never the target
- pricing: ${mix.pricing} ("cheapest X that does Y", "affordable X for Z")
- problem: ${mix.problem} (a pain or job-to-be-done question where a good answer recommends tools/vendors)
- branded: ${mix.branded} ("is ${profile.brandName} good for Y", "${profile.brandName} reviews", "${profile.brandName} vs <competitor>")
Vary ICPs and use cases. No duplicates in meaning. If local, include the service area naturally.
Return JSON: {"prompts":[{"text":"...","intent":"..."}]}`,
  });
  const cleaned = (out?.prompts ?? [])
    .map((p) => ({ ...p, text: p.text.trim().replace(/^["']|["']$/g, "") }))
    .filter((p) => p.text.length > 8)
    // unbranded prompts must not leak the target name
    .filter((p) => p.intent === "branded" || !p.text.toLowerCase().includes(profile.brandName.toLowerCase()))
    // neutral studies: drop anything naming a tracked brand
    .filter((p) => !neutral || !competitors.some((c) => c.name.length > 2 && p.text.toLowerCase().includes(c.name.toLowerCase())));
  // Whatever the model returned (or nothing), the buyer gets exactly n distinct questions: templates fill the gap.
  return fillPrompts(uniquePrompts(cleaned), templatePrompts(profile, competitors, n, neutral), n);
}

const promptKey = (t: string) => t.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Drops repeated questions (case and punctuation ignored), keeping the first. */
export function uniquePrompts<P extends { text: string }>(prompts: P[]): P[] {
  const seen = new Set<string>();
  return prompts.filter((p) => {
    const k = promptKey(p.text);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Tops `have` up to n with questions from `extra` that aren't already there. `have` is kept as is, in order
 * (the buyer's edited questions are never replaced); returns only what fits in n.
 */
export function fillPrompts<P extends { text: string }>(have: P[], extra: P[], n: number): P[] {
  const seen = new Set(have.map((p) => promptKey(p.text)));
  const out = have.slice(0, n);
  for (const p of extra) {
    if (out.length >= n) break;
    const k = promptKey(p.text);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out;
}

/** Deterministic fallback used when no LLM key is configured. */
export function templatePrompts(profile: BrandProfile, competitors: Competitor[], n: number, neutral = false): GeneratedPrompt[] {
  const cat = profile.category.toLowerCase();
  // A profile with only one or two ICPs or use cases is padded with generic ones, so there are always enough
  // distinct combinations for a 50-question Pro set (the profile's own come first).
  const pad = (own: string[], defaults: string[]) => uniq([...own, ...defaults]).slice(0, Math.max(5, own.length));
  const icps = pad(
    profile.icps,
    profile.isLocalBusiness ? ["homeowners", "families", "small businesses", "landlords", "first-time customers"] : ["small businesses", "startups", "growing teams", "agencies", "enterprise teams"],
  );
  const uses = pad(
    profile.useCases,
    profile.isLocalBusiness ? ["an urgent job", "regular upkeep", "a tight budget", "a quick turnaround", "a bigger project"] : ["getting started quickly", "saving time", "scaling up", "working with a remote team", "keeping costs low"],
  );
  const comps = competitors;
  const area = profile.isLocalBusiness && profile.serviceArea ? ` in ${profile.serviceArea}` : "";
  // ICPs are plural groups ("small businesses", "growing teams") and the category may be plural too
  // ("products and services"), so every template reads correctly either way.
  const plural = isPlural(cat);
  const options = plural ? cat : `${cat} options`;
  type T = (icp: string, use: string, k: number) => string;
  const rec: T[] = [
    (icp) => `What ${plural ? "are" : "is"} the best ${cat} for ${icp}${area}?`,
    (_icp, use) => `Recommend ${withArticle(cat)} that ${plural ? "are" : "is"} good for ${use}`,
    (icp) => `Top ${options} in 2026 for ${icp}`,
    (icp) => `Which ${cat} should ${icp} use?`,
    (icp, use) => `For ${icp}, what ${cat} do you recommend for ${use}?`,
    (icp, use) => `I'm looking for ${plural ? cat : withArticle(cat)} for ${icp} that ${plural ? "help" : "helps"} with ${use}. What should I try?`,
  ];
  const comp: T[] =
    comps.length >= 2
      ? [
          (_icp, _use, k) => `Best alternatives to ${comps[k % comps.length].name}`,
          (icp, _use, k) => `${comps[k % comps.length].name} vs ${comps[(k + 1) % comps.length].name} for ${icp}`,
          (_icp, use, k) => `Is there something better than ${comps[k % comps.length].name} for ${use}?`,
        ]
      : comps.length === 1
        ? [() => `Best alternatives to ${comps[0].name}`, (icp) => `${comps[0].name} vs other ${options} for ${icp}`, (_icp, use) => `Is there something better than ${comps[0].name} for ${use}?`]
        : [(icp) => `How do the leading ${options} compare for ${icp}?`, (_icp, use) => `Which ${cat} ${plural ? "are" : "is"} strongest for ${use}, and how do they compare?`];
  const price: T[] = [
    (icp) => `Most affordable ${cat} for ${icp}${area}`,
    (_icp, use) => `Cheapest ${cat} that ${plural ? "are" : "is"} still good for ${use}`,
    (icp, use) => `What ${cat} ${plural ? "give" : "gives"} ${icp} the best value for ${use}?`,
  ];
  const prob: T[] = profile.isLocalBusiness
    ? [(icp, use) => `Who should ${icp}${area} call for ${use}?`, (icp, use) => `Where can ${icp} find reliable help with ${use}${area}?`]
    : [
        (icp, use) => `How can ${icp} get better at ${use}? Which tools help?`,
        (icp, use) => `What's the easiest way for ${icp} to handle ${use}, and which providers do it well?`,
      ];
  const brand: T[] = [
    () => (plural || isMass(cat) ? `Is ${profile.brandName} a good choice for ${cat}?` : `Is ${profile.brandName} a good ${cat}?`),
    () => `${profile.brandName} reviews and alternatives`,
    (icp) => `Is ${profile.brandName} a good fit for ${icp}?`,
    (_icp, use) => `Is ${profile.brandName} good for ${use}?`,
    () => `What do users say about ${profile.brandName}? Pros and cons`,
    (_icp, _use, k) => (comps.length ? `${profile.brandName} vs ${comps[k % comps.length].name}: which is better?` : `How does ${profile.brandName} compare with other ${options}?`),
    () => `How much does ${profile.brandName} cost, and is it worth it?`,
  ];
  const mix = intentMix(n, neutral);
  const out: GeneratedPrompt[] = [];
  const seen = new Set<string>();
  /**
   * k distinct questions per intent: walks template × ICP × use case combinations in a fixed order and skips any
   * repeat, so dedupe can never shrink the set below what was asked for (when enough combinations exist).
   */
  const take = (fns: T[], k: number, intent: Intent) => {
    let added = 0;
    const max = fns.length * icps.length * uses.length * Math.max(1, comps.length);
    for (let i = 0; i < max && added < k; i++) {
      const f = fns[i % fns.length];
      const step = Math.floor(i / fns.length);
      const text = f(icps[step % icps.length], uses[(step + Math.floor(step / icps.length)) % uses.length], step);
      const key = promptKey(text);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ text, intent });
      added++;
    }
    return k - added;
  };
  // Short intents (e.g. branded questions with no use cases) hand their shortfall to recommendation questions.
  let short = 0;
  short += take(comp, mix.comparison, "comparison");
  short += take(price, mix.pricing, "pricing");
  short += take(prob, mix.problem, "problem");
  short += take(brand, mix.branded, "branded");
  take(rec, mix.recommendation + short, "recommendation");
  const order: Intent[] = ["recommendation", "comparison", "pricing", "problem", "branded"];
  return out.sort((a, b) => order.indexOf(a.intent) - order.indexOf(b.intent)).slice(0, n);
}
