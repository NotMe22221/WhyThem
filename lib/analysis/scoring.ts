/** Metrics & AI Visibility Score. Pure — unit tested. See /methodology for the public description. */
import type { SourceType } from "@/lib/domains";

export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 0];
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

export type ExtractedAnswer = {
  engine: string;
  promptId: string;
  run: number;
  noResult: boolean;
  ok: boolean;
  brandsInOrder: string[]; // brand keys in order of first mention
  recommended: string[]; // brand keys recommended (positive pick)
  sentiment: Record<string, number>; // brand key -> -1..1
  quotes: Record<string, string>;
  targetCited: boolean;
  citations: { url: string; title?: string; domain: string; type: SourceType }[];
};

export type EngineMetrics = {
  engine: string;
  answers: number;
  mentionRate: number;
  ci: [number, number];
  recRate: number;
  citationRate: number;
  top3WhenMentioned: number | null;
  sentiment: number | null;
  available: boolean;
  noResultCount: number;
};

export type BrandRow = {
  key: string;
  name: string;
  domain: string;
  isTarget: boolean;
  mentions: number;
  mentionRate: number;
  recRate: number;
  sov: number;
  promptsWon: number;
  perEngine: Record<string, number>;
};

export const SCORE_WEIGHTS = { mention: 0.4, sov: 0.2, citation: 0.15, sentiment: 0.15, tech: 0.1 };

export function gradeFor(score: number) {
  if (score >= 80) return "Category leader";
  if (score >= 60) return "Frequently recommended";
  if (score >= 40) return "In the conversation";
  if (score >= 20) return "Rarely mentioned";
  return "Invisible";
}

export function computeMetrics(
  answers: ExtractedAnswer[],
  engines: string[],
  brands: { key: string; name: string; domain: string; isTarget?: boolean }[],
  tech: number,
) {
  const valid = answers.filter((a) => a.ok && !a.noResult);
  const engineMetrics: Record<string, EngineMetrics> = {};
  for (const e of engines) {
    const all = answers.filter((a) => a.engine === e);
    const A = valid.filter((a) => a.engine === e);
    const n = A.length;
    const mentioned = A.filter((a) => a.brandsInOrder.includes("target"));
    const k = mentioned.length;
    const top3 = mentioned.filter((a) => a.brandsInOrder.indexOf("target") < 3).length;
    const sents = mentioned.map((a) => a.sentiment["target"]).filter((s): s is number => typeof s === "number");
    const errors = all.filter((a) => !a.ok).length;
    engineMetrics[e] = {
      engine: e,
      answers: n,
      mentionRate: n ? k / n : 0,
      ci: wilson(k, n),
      recRate: n ? A.filter((a) => a.recommended.includes("target")).length / n : 0,
      citationRate: n ? A.filter((a) => a.targetCited).length / n : 0,
      top3WhenMentioned: k ? top3 / k : null,
      sentiment: sents.length ? sents.reduce((x, y) => x + y, 0) / sents.length : null,
      available: all.length > 0 && errors / all.length <= 0.5 && (n > 0 || all.some((a) => a.noResult)),
      noResultCount: all.filter((a) => a.noResult).length,
    };
  }
  const usable = engines.filter((e) => engineMetrics[e].available && engineMetrics[e].answers > 0);
  const avg = (f: (m: EngineMetrics) => number | null) => {
    const vals = usable.map((e) => f(engineMetrics[e])).filter((v): v is number => v != null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  };

  // Brand leaderboard (equal weight per engine for rates; raw counts for SOV).
  const totalMentions: Record<string, number> = {};
  const brandRows: BrandRow[] = brands.map((b) => {
    const perEngine: Record<string, number> = {};
    for (const e of usable) {
      const A = valid.filter((a) => a.engine === e);
      perEngine[e] = A.length ? A.filter((a) => a.brandsInOrder.includes(b.key)).length / A.length : 0;
    }
    const mentions = valid.filter((a) => a.brandsInOrder.includes(b.key)).length;
    totalMentions[b.key] = mentions;
    const recs = usable.map((e) => {
      const A = valid.filter((a) => a.engine === e);
      return A.length ? A.filter((a) => a.recommended.includes(b.key)).length / A.length : 0;
    });
    return {
      key: b.key,
      name: b.name,
      domain: b.domain,
      isTarget: !!b.isTarget,
      mentions,
      mentionRate: usable.length ? Object.values(perEngine).reduce((x, y) => x + y, 0) / usable.length : 0,
      recRate: recs.length ? recs.reduce((x, y) => x + y, 0) / recs.length : 0,
      sov: 0,
      promptsWon: 0,
      perEngine,
    };
  });
  const sumMentions = Object.values(totalMentions).reduce((a, b) => a + b, 0);
  for (const r of brandRows) r.sov = sumMentions ? r.mentions / sumMentions : 0;

  // Prompt winners
  const promptIds = [...new Set(valid.map((a) => a.promptId))];
  const promptWinners: Record<string, string | null> = {};
  for (const pid of promptIds) {
    const A = valid.filter((a) => a.promptId === pid);
    let best: string | null = null;
    let bestScore = 0;
    for (const b of brandRows) {
      const m = A.filter((a) => a.brandsInOrder.includes(b.key)).length;
      const r = A.filter((a) => a.recommended.includes(b.key)).length;
      const s = m + r * 0.01;
      if (s > bestScore) {
        bestScore = s;
        best = b.key;
      }
    }
    promptWinners[pid] = best;
    const row = brandRows.find((b) => b.key === best);
    if (row) row.promptsWon++;
  }
  brandRows.sort((a, b) => b.sov - a.sov || b.mentionRate - a.mentionRate);

  const target = brandRows.find((b) => b.isTarget);
  const maxSov = Math.max(0, ...brandRows.map((b) => b.sov));
  const overall = {
    mentionRate: avg((m) => m.mentionRate),
    recRate: avg((m) => m.recRate),
    citationRate: avg((m) => m.citationRate),
    sentiment: (() => {
      const v = usable.map((e) => engineMetrics[e].sentiment).filter((s): s is number => s != null);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    })(),
    sov: target?.sov ?? 0,
    tech,
    promptsWon: target?.promptsWon ?? 0,
    promptsTotal: promptIds.length,
    answersTotal: valid.length,
  };
  const sovNorm = maxSov > 0 ? Math.min(1, overall.sov / maxSov) : 0;
  const sentNorm = overall.sentiment == null ? 0.5 : (overall.sentiment + 1) / 2;
  const score = Math.round(
    100 *
      (SCORE_WEIGHTS.mention * overall.mentionRate +
        SCORE_WEIGHTS.sov * sovNorm +
        SCORE_WEIGHTS.citation * overall.citationRate +
        SCORE_WEIGHTS.sentiment * (overall.mentionRate > 0 ? sentNorm : 0) +
        SCORE_WEIGHTS.tech * tech),
  );

  // Citation source map
  const byType: Record<string, number> = {};
  const byDomain: Record<string, { domain: string; count: number; engines: Set<string>; types: Map<SourceType, number>; urls: Map<string, { title?: string; type: SourceType; count: number; engines: Set<string> }> }> = {};
  let totalCites = 0;
  for (const a of valid) {
    for (const c of a.citations) {
      totalCites++;
      byType[c.type] = (byType[c.type] ?? 0) + 1;
      const d = (byDomain[c.domain] ??= { domain: c.domain, count: 0, engines: new Set(), types: new Map(), urls: new Map() });
      d.count++;
      d.engines.add(a.engine);
      d.types.set(c.type, (d.types.get(c.type) ?? 0) + 1);
      const key = c.url.replace(/[#?].*$/, "");
      // Each URL keeps its own type: a vendor-looking homepage must not retype the site's articles.
      const u = d.urls.get(key) ?? { title: c.title, type: c.type, count: 0, engines: new Set<string>() };
      u.count++;
      u.engines.add(a.engine);
      d.urls.set(key, u);
    }
  }
  const sourceShare = Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, totalCites ? v / totalCites : 0]));
  const topDomains = Object.values(byDomain)
    .sort((a, b) => b.count - a.count)
    .slice(0, 25)
    .map((d) => ({ domain: d.domain, count: d.count, engines: [...d.engines], type: domainType(d.types) }));
  const topUrls = Object.values(byDomain)
    .flatMap((d) => [...d.urls.entries()].map(([url, u]) => ({ url, title: u.title, count: u.count, engines: [...u.engines], type: u.type, domain: d.domain })))
    .sort((a, b) => b.count - a.count)
    .slice(0, 60);

  return {
    score,
    grade: gradeFor(score),
    engines: engineMetrics,
    usableEngines: usable,
    overall,
    brands: brandRows,
    promptWinners,
    sources: { share: sourceShare, totalCitations: totalCites, topDomains, topUrls },
  };
}

/** A domain's type: its most common citation type; on a tie, anything but "competitor" (one vendor-looking page doesn't make a site a vendor). */
export function domainType(types: Map<SourceType, number>): SourceType {
  let best: SourceType = "other";
  let n = -1;
  for (const [t, c] of types) {
    if (c > n || (c === n && best === "competitor")) {
      best = t;
      n = c;
    }
  }
  return best;
}

export type Metrics = ReturnType<typeof computeMetrics>;
