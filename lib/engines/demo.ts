import type { EngineId, EngineResult, RunOpts } from "./types";

/**
 * DEMO engine: deterministic, clearly-synthetic answers so the whole product can be
 * exercised without API keys. Reports built from it are flagged `demo` and show a banner.
 * Never used for paid reports in production.
 */
function rng(seedStr: string) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) h = Math.imul(h ^ seedStr.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ENGINE_BIAS: Record<EngineId, number> = {
  chatgpt_app: 0.22,
  chatgpt_api: 0.3,
  gemini_api: 0.35,
  gemini_app: 0.35,
  perplexity_api: 0.4,
  claude_api: 0.33,
  google_aio: 0.28,
  web_answer: 0.38,
};

const REASONS = [
  "is widely recommended for its ease of use",
  "stands out for strong integrations",
  "is a popular choice with small teams",
  "offers good value for the price",
  "is often praised in user reviews",
  "has a generous free tier",
  "is known for reliable customer support",
];

export async function demoAnswer(id: EngineId, prompt: string, opts: RunOpts): Promise<EngineResult> {
  const ctx = opts.demoContext;
  const r = rng(`${id}|${prompt}|${opts.seed ?? ""}`);
  await new Promise((res) => setTimeout(res, 150 + r() * 500));
  if (!ctx) return { ok: false, answerText: "", citations: [], collectedVia: "demo", latencyMs: 0, costUsd: 0, error: "no demo context" };

  if (id === "google_aio" && r() < 0.35) {
    return { ok: true, noResult: true, answerText: "", citations: [], collectedVia: "demo", latencyMs: 300, costUsd: 0 };
  }

  const comps = [...ctx.competitors].sort(() => r() - 0.5);
  // Competitors early in the list are "category leaders" more often.
  const picks = ctx.competitors
    .map((c, i) => ({ c, w: r() * (1.4 - i * 0.12) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, 3 + Math.floor(r() * 3))
    .map((x) => x.c);
  const includeTarget = r() < ENGINE_BIAS[id] + (/\b(is|reviews?)\b/i.test(prompt) && prompt.toLowerCase().includes(ctx.target.name.toLowerCase()) ? 0.5 : 0);
  if (includeTarget) picks.splice(Math.min(picks.length, 1 + Math.floor(r() * 3)), 0, ctx.target);

  const lines = picks.map((b, i) => `${i + 1}. **${b.name}** — ${b.name} ${REASONS[Math.floor(r() * REASONS.length)]}.`);
  const answer = `Here are some good options for "${prompt}":\n\n${lines.join("\n")}\n\nThe best choice depends on your budget and team size. (Demo answer — synthetic data.)`;

  const lead = comps[0]?.name ?? "tools";
  const pool = [
    { url: `https://www.g2.com/categories/demo-${slug(lead)}`, title: `Best ${lead} alternatives — G2 (demo)` },
    { url: `https://www.reddit.com/r/demo/comments/${slug(prompt).slice(0, 30)}`, title: `What do you use? (r/demo)` },
    { url: `https://demo-reviews.example.net/best-tools-2026`, title: `11 Best Tools for 2026 (demo listicle)` },
    { url: `https://${picks[0]?.domain ?? "example.org"}/`, title: `${picks[0]?.name ?? "Vendor"} homepage` },
    { url: `https://en.wikipedia.org/wiki/${encodeURIComponent(lead)}`, title: `${lead} — Wikipedia` },
    { url: `https://www.youtube.com/watch?v=demo${Math.floor(r() * 1000)}`, title: `Top tools compared (demo video)` },
  ];
  const n = 2 + Math.floor(r() * 4);
  const citations = pool
    .sort(() => r() - 0.5)
    .slice(0, n)
    .map((c) => ({ ...c, domain: new URL(c.url).hostname.replace(/^www\.|^en\./, "") }));
  if (includeTarget && r() < 0.3) citations.push({ url: `https://${ctx.target.domain}/`, title: ctx.target.name, domain: ctx.target.domain });

  return { ok: true, answerText: answer, citations, model: "demo", collectedVia: "demo", latencyMs: 400, costUsd: 0 };
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
