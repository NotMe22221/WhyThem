import "server-only";
import { z } from "zod";
import { structured } from "@/lib/llm";
import type { BrandProfile, Competitor } from "./site";
import { isMass, isPlural, withArticle } from "@/lib/analysis/grammar";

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
  if (cleaned.length >= Math.min(n, 5)) return cleaned.slice(0, n);
  return templatePrompts(profile, competitors, n, neutral);
}

/** Deterministic fallback used when no LLM key is configured. */
export function templatePrompts(profile: BrandProfile, competitors: Competitor[], n: number, neutral = false): GeneratedPrompt[] {
  const cat = profile.category.toLowerCase();
  const icps = profile.icps.length ? profile.icps : ["small businesses", "startups", "growing teams", "agencies", "enterprise teams"];
  const uses = profile.useCases.length ? profile.useCases : ["getting started quickly", "saving time", "scaling up", "working with a remote team", "keeping costs low"];
  const comps = competitors;
  const area = profile.isLocalBusiness && profile.serviceArea ? ` in ${profile.serviceArea}` : "";
  // ICPs are plural groups ("small businesses", "growing teams") and the category may be plural too
  // ("products and services"), so every template reads correctly either way.
  const plural = isPlural(cat);
  const options = plural ? cat : `${cat} options`;
  const rec = [
    (i: number) => `What ${plural ? "are" : "is"} the best ${cat} for ${icps[i % icps.length]}${area}?`,
    (i: number) => `Recommend ${withArticle(cat)} that ${plural ? "are" : "is"} good for ${uses[i % uses.length]}`,
    (i: number) => `Top ${options} in 2026 for ${icps[(i + 1) % icps.length]}`,
    (i: number) => `Which ${cat} should ${icps[(i + 2) % icps.length]} use?`,
    (i: number) => `For ${icps[(i + 3) % icps.length]}, what ${cat} do you recommend for ${uses[(i + 1) % uses.length]}?`,
  ];
  const comp =
    comps.length >= 2
      ? [(i: number) => `Best alternatives to ${comps[i % comps.length].name}`, (i: number) => `${comps[i % comps.length].name} vs ${comps[(i + 1) % comps.length].name} for ${icps[i % icps.length]}`]
      : comps.length === 1
        ? [() => `Best alternatives to ${comps[0].name}`, (i: number) => `${comps[0].name} vs other ${options} for ${icps[i % icps.length]}`]
        : [(i: number) => `How do the leading ${options} compare for ${icps[i % icps.length]}?`];
  const price = [(i: number) => `Most affordable ${cat} for ${icps[i % icps.length]}${area}`, (i: number) => `Cheapest ${cat} that ${plural ? "are" : "is"} still good for ${uses[i % uses.length]}`];
  const prob = [(i: number) => `How can ${icps[i % icps.length]} get better at ${uses[i % uses.length]}? Which tools help?`];
  const brand = [() => (plural || isMass(cat) ? `Is ${profile.brandName} a good choice for ${cat}?` : `Is ${profile.brandName} a good ${cat}?`), () => `${profile.brandName} reviews and alternatives`];
  const mix = intentMix(n, neutral);
  const out: GeneratedPrompt[] = [];
  const push = (fns: ((i: number) => string)[], k: number, intent: Intent) => {
    for (let i = 0; i < k; i++) out.push({ text: fns[i % fns.length](Math.floor(i / fns.length) + i), intent });
  };
  push(rec, mix.recommendation, "recommendation");
  push(comp, mix.comparison, "comparison");
  push(price, mix.pricing, "pricing");
  push(prob, mix.problem, "problem");
  push(brand, mix.branded, "branded");
  const seen = new Set<string>();
  return out.filter((p) => (seen.has(p.text) ? false : (seen.add(p.text), true))).slice(0, n);
}
