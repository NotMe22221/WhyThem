import Anthropic from "@anthropic-ai/sdk";
import "server-only";
import { env, has, isProd } from "@/lib/env";
import { fetchJson, withSlot } from "@/lib/http";
import { PRICES } from "@/lib/costs";
import { domainOfUrl } from "@/lib/domains";
import { webAnswer } from "@/lib/contextdev";
import { demoAnswer } from "./demo";
import { ENGINE_LABELS, type EngineAdapter, type EngineCitation, type EngineId, type EngineResult, type RunOpts } from "./types";

const fail = (error: string, t0: number, via: EngineResult["collectedVia"]): EngineResult => ({
  ok: false,
  answerText: "",
  citations: [],
  collectedVia: via,
  latencyMs: Date.now() - t0,
  costUsd: 0,
  error,
});

function dedupeCitations(list: { url?: string; title?: string; citedText?: string }[]): EngineCitation[] {
  const seen = new Set<string>();
  const out: EngineCitation[] = [];
  for (const c of list) {
    if (!c.url || !/^https?:\/\//.test(c.url)) continue;
    const key = c.url.replace(/[#?].*$/, "").replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ url: c.url, title: c.title, domain: domainOfUrl(c.url), citedText: c.citedText });
  }
  return out;
}

/* ---------------- DataForSEO (ChatGPT app, Gemini app, Google AI Overviews) ---------------- */

function dfsAuth() {
  return "Basic " + Buffer.from(`${env.DATAFORSEO_LOGIN}:${env.DATAFORSEO_PASSWORD}`).toString("base64");
}

type DfsSource = { url?: string; title?: string; domain?: string; snippet?: string };
type DfsResp = {
  cost?: number;
  tasks?: {
    status_code?: number;
    status_message?: string;
    cost?: number;
    result?: {
      model?: string;
      markdown?: string;
      sources?: DfsSource[];
      items?: {
        type?: string;
        markdown?: string;
        text?: string;
        sources?: DfsSource[];
        references?: DfsSource[];
        items?: { type?: string; text?: string; markdown?: string; references?: DfsSource[] }[];
      }[];
    }[];
  }[];
};

/** SERP live/advanced task (AI Overview fields per DataForSEO docs). */
type DfsAioEl = {
  type?: string;
  title?: string;
  text?: string;
  markdown?: string;
  snippet?: string;
  url?: string;
  domain?: string;
  references?: DfsSource[];
  components?: { text?: string; markdown?: string; references?: DfsSource[] }[];
};
type DfsSerpItem = { type?: string; markdown?: string; items?: (DfsAioEl & { items?: DfsAioEl[] })[] };
type DfsSerpTask = { status_code?: number; status_message?: string; cost?: number; result?: { items?: DfsSerpItem[] }[] };

function dfsLlmAdapter(id: "chatgpt_app" | "gemini_app", path: string): EngineAdapter {
  return {
    id,
    label: ENGINE_LABELS[id].label,
    shortLabel: ENGINE_LABELS[id].short,
    maxConcurrency: 10,
    available: () => has.dataforseo,
    async run(prompt, opts) {
      const t0 = Date.now();
      const task: Record<string, unknown> = {
        keyword: prompt.replace(/%/g, "%25").replace(/\+/g, "%2B"),
        location_code: opts.locationCode ?? 2840,
        language_code: opts.languageCode ?? "en",
      };
      if (id === "chatgpt_app") task.force_web_search = true;
      const res = await withSlot("dataforseo", 10, () =>
        fetchJson<DfsResp>(`https://api.dataforseo.com/v3/ai_optimization/${path}/llm_scraper/live/advanced`, {
          method: "POST",
          headers: { Authorization: dfsAuth(), "Content-Type": "application/json" },
          body: JSON.stringify([task]),
          timeoutMs: 150_000,
        }),
      );
      const t = res.data?.tasks?.[0];
      if (!res.ok || !t || (t.status_code && t.status_code >= 40000)) {
        return fail(res.error ?? t?.status_message ?? "DataForSEO error", t0, "app_scraper");
      }
      const r = t.result?.[0];
      const answer =
        r?.markdown ??
        (r?.items ?? []).map((i) => i.markdown ?? i.text ?? "").filter(Boolean).join("\n\n");
      const sources = [...(r?.sources ?? []), ...(r?.items ?? []).flatMap((i) => i.sources ?? [])];
      return {
        ok: !!answer,
        answerText: answer ?? "",
        citations: dedupeCitations(sources),
        model: r?.model,
        collectedVia: "app_scraper",
        latencyMs: Date.now() - t0,
        costUsd: t.cost ?? res.data?.cost ?? PRICES.dataforseoLlmLive,
        error: answer ? undefined : "empty answer",
      };
    },
  };
}

const googleAio: EngineAdapter = {
  id: "google_aio",
  label: ENGINE_LABELS.google_aio.label,
  shortLabel: ENGINE_LABELS.google_aio.short,
  maxConcurrency: 6,
  available: () => has.dataforseo,
  async run(prompt, opts) {
    const t0 = Date.now();
    const res = await withSlot("dataforseo", 10, () =>
      fetchJson<DfsResp>("https://api.dataforseo.com/v3/serp/google/organic/live/advanced", {
        method: "POST",
        headers: { Authorization: dfsAuth(), "Content-Type": "application/json" },
        body: JSON.stringify([
          {
            keyword: prompt,
            location_code: opts.locationCode ?? 2840,
            language_code: opts.languageCode ?? "en",
            device: "desktop",
            load_async_ai_overview: true,
          },
        ]),
        timeoutMs: 120_000,
      }),
    );
    const t = res.data?.tasks?.[0] as DfsSerpTask | undefined;
    // Task-level errors (e.g. out of credit, bad parameter) must fail, not look like "no AI Overview".
    if (!res.ok || !t || (t.status_code && t.status_code !== 20000)) {
      return fail(res.error ?? t?.status_message ?? "DataForSEO SERP error", t0, "serp");
    }
    const cost = t.cost ?? res.data?.cost ?? PRICES.dataforseoSerpLive;
    const top = t.result?.[0]?.items ?? [];
    // Standalone AI Overview, or one nested inside the knowledge panel.
    const aio =
      top.find((i) => i.type === "ai_overview") ??
      top.find((i) => i.type === "knowledge_graph_ai_overview_item") ??
      top.flatMap((i) => i.items ?? []).find((i) => i.type === "knowledge_graph_ai_overview_item");
    if (!aio) {
      return { ok: true, noResult: true, answerText: "", citations: [], collectedVia: "serp", latencyMs: Date.now() - t0, costUsd: cost };
    }
    const els = aio.items ?? [];
    const parts = els.flatMap((e) =>
      e.type === "ai_overview_expanded_element" ? (e.components ?? []).map((c) => c.markdown ?? c.text ?? "") : [e.markdown ?? e.text ?? e.snippet ?? ""],
    );
    const text = (aio.markdown ?? "").trim() || parts.filter(Boolean).join("\n\n");
    const refs: DfsSource[] = els.flatMap((e) => [
      ...(e.references ?? []),
      ...(e.components ?? []).flatMap((c) => c.references ?? []),
      ...(e.type === "ai_overview_video_element" && e.url ? [{ url: e.url, title: e.title, domain: e.domain }] : []),
    ]);
    return {
      ok: true,
      noResult: !text,
      answerText: text,
      citations: dedupeCitations(refs),
      collectedVia: "serp",
      latencyMs: Date.now() - t0,
      costUsd: cost,
    };
  },
};

/* ---------------- Perplexity Agent API ---------------- */

const perplexity: EngineAdapter = {
  id: "perplexity_api",
  label: ENGINE_LABELS.perplexity_api.label,
  shortLabel: ENGINE_LABELS.perplexity_api.short,
  maxConcurrency: 8,
  available: () => has.perplexity,
  async run(prompt, opts) {
    const t0 = Date.now();
    const res = await withSlot("perplexity", 8, () =>
      fetchJson<{
        model?: string;
        output?: {
          type: string;
          results?: { id?: number; url?: string; title?: string; snippet?: string }[];
          content?: { type: string; text?: string }[];
        }[];
        usage?: { input_tokens?: number; output_tokens?: number; cost?: { total_cost?: number } };
        error?: unknown;
      }>("https://api.perplexity.ai/v1/agent", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.PERPLEXITY_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "perplexity/sonar",
          input: prompt,
          tools: [{ type: "web_search", ...(opts.countryCode ? { user_location: { country: opts.countryCode } } : {}) }],
          max_output_tokens: 1200,
        }),
        timeoutMs: 90_000,
      }),
    );
    if (!res.ok || !res.data) return fail(res.error ?? "Perplexity error", t0, "api");
    const out = res.data.output ?? [];
    const text = out
      .filter((o) => o.type === "message")
      .flatMap((o) => o.content ?? [])
      .filter((c) => c.type === "output_text")
      .map((c) => c.text ?? "")
      .join("\n");
    const results = out.filter((o) => o.type === "search_results").flatMap((o) => o.results ?? []);
    const u = res.data.usage;
    const cost =
      u?.cost?.total_cost ??
      (u?.input_tokens ?? 0) * PRICES.perplexity.in + (u?.output_tokens ?? 0) * PRICES.perplexity.out + PRICES.perplexity.search;
    return {
      ok: !!text,
      answerText: text,
      citations: dedupeCitations(results),
      model: res.data.model ?? "perplexity/sonar",
      collectedVia: "api",
      latencyMs: Date.now() - t0,
      costUsd: cost,
      error: text ? undefined : "empty answer",
    };
  },
};

/* ---------------- Anthropic Claude (Haiku 5.5 + web search) ---------------- */

let anthropicClient: Anthropic | null = null;
function anthropic() {
  // Official SDK: built-in retries (2) on 429/5xx/timeouts.
  return (anthropicClient ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 120_000, maxRetries: 2 }));
}

const claude: EngineAdapter = {
  id: "claude_api",
  label: ENGINE_LABELS.claude_api.label,
  shortLabel: ENGINE_LABELS.claude_api.short,
  maxConcurrency: 5,
  available: () => has.anthropic,
  async run(prompt, opts) {
    const t0 = Date.now();
    const tools: Anthropic.ToolUnion[] = [
      { type: "web_search_20260318", name: "web_search", max_uses: 3, user_location: { type: "approximate", country: opts.countryCode ?? "US" } },
    ];
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
    const usage = { input: 0, output: 0, searches: 0 };
    const all: Anthropic.ContentBlock[] = [];
    let container: string | undefined;
    try {
      const res = await withSlot("anthropic", 5, async () => {
        let r: Anthropic.Message | null = null;
        // Server-side web search can pause the turn: resume by sending the response back unchanged (capped).
        for (let i = 0; i < 4; i++) {
          r = await anthropic().messages.create({
            model: "claude-haiku-5-5",
            // Thinking is on by default on Haiku 5.5 and shares this budget, so leave room for the answer.
            max_tokens: 8000,
            output_config: { effort: "low" },
            messages,
            tools,
            ...(container ? { container } : {}),
          });
          usage.input += r.usage.input_tokens;
          usage.output += r.usage.output_tokens;
          usage.searches += r.usage.server_tool_use?.web_search_requests ?? 0;
          all.push(...r.content);
          if (r.container?.id) container = r.container.id;
          if (r.stop_reason !== "pause_turn") break;
          messages.push({ role: "assistant", content: r.content });
        }
        return r!;
      });
      const text = all
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("")
        .trim();
      const cited: { url?: string; title?: string; citedText?: string }[] = [];
      for (const b of all) {
        if (b.type === "text") {
          for (const c of b.citations ?? []) if (c.type === "web_search_result_location") cited.push({ url: c.url, title: c.title ?? undefined, citedText: c.cited_text });
        } else if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
          // Sources the engine read, even when not quoted inline.
          for (const x of b.content) if (x.type === "web_search_result") cited.push({ url: x.url, title: x.title });
        }
      }
      const cost = usage.input * PRICES.anthropicHaiku.in + usage.output * PRICES.anthropicHaiku.out + usage.searches * PRICES.anthropicHaiku.search;
      const refused = res.stop_reason === "refusal";
      const ok = !!text && !refused && res.stop_reason !== "pause_turn";
      return {
        ok,
        answerText: text,
        citations: dedupeCitations(cited),
        model: res.model,
        collectedVia: "api",
        latencyMs: Date.now() - t0,
        costUsd: cost,
        error: ok ? undefined : refused ? "refusal" : text ? `stop_reason ${res.stop_reason}` : "empty answer",
      };
    } catch (e) {
      const msg = e instanceof Anthropic.APIError ? `Anthropic ${e.status ?? ""}: ${e.message}` : String(e);
      const cost = usage.input * PRICES.anthropicHaiku.in + usage.output * PRICES.anthropicHaiku.out + usage.searches * PRICES.anthropicHaiku.search;
      return { ...fail(msg, t0, "api"), costUsd: cost };
    }
  },
};

/* ---------------- OpenAI Responses API + web_search ---------------- */

const chatgptApi: EngineAdapter = {
  id: "chatgpt_api",
  label: ENGINE_LABELS.chatgpt_api.label,
  shortLabel: ENGINE_LABELS.chatgpt_api.short,
  maxConcurrency: 8,
  available: () => has.openai,
  async run(prompt, opts) {
    const t0 = Date.now();
    const res = await withSlot("openai", 8, () =>
      fetchJson<{
        model?: string;
        output?: {
          type: string;
          content?: { type: string; text?: string; annotations?: { type: string; url?: string; title?: string }[] }[];
        }[];
        usage?: { input_tokens?: number; output_tokens?: number };
      }>("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "gpt-5.4-mini",
          input: prompt,
          tools: [{ type: "web_search", user_location: { type: "approximate", country: opts.countryCode ?? "US" } }],
          tool_choice: "required",
          max_tool_calls: 2,
        }),
        timeoutMs: 90_000,
      }),
    );
    if (!res.ok || !res.data) return fail(res.error ?? "OpenAI error", t0, "api");
    const out = res.data.output ?? [];
    const parts = out.filter((o) => o.type === "message").flatMap((o) => o.content ?? []);
    const text = parts.map((p) => p.text ?? "").join("");
    const cites = parts.flatMap((p) => (p.annotations ?? []).filter((a) => a.type === "url_citation"));
    const searches = out.filter((o) => o.type === "web_search_call").length;
    const u = res.data.usage ?? {};
    const cost =
      (u.input_tokens ?? 0) * PRICES.openaiMini.in + (u.output_tokens ?? 0) * PRICES.openaiMini.out + searches * PRICES.openaiMini.search;
    return {
      ok: !!text,
      answerText: text,
      citations: dedupeCitations(cites),
      model: res.data.model,
      collectedVia: "api",
      latencyMs: Date.now() - t0,
      costUsd: cost,
      error: text ? undefined : "empty answer",
    };
  },
};

/* ---------------- Gemini API + Google Search grounding ---------------- */

type GeminiResp = {
  modelVersion?: string;
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
    groundingMetadata?: { webSearchQueries?: string[]; groundingChunks?: { web?: { uri?: string; title?: string; domain?: string } }[] };
  }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
};

const DOMAIN_RE = /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i;

const geminiApi: EngineAdapter = {
  id: "gemini_api",
  label: ENGINE_LABELS.gemini_api.label,
  shortLabel: ENGINE_LABELS.gemini_api.short,
  maxConcurrency: 6,
  available: () => has.gemini,
  async run(prompt) {
    const t0 = Date.now();
    const res = await withSlot("gemini", 6, () =>
      fetchJson<GeminiResp>(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": env.GEMINI_API_KEY!, "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [{ google_search: {} }] }),
        timeoutMs: 90_000,
      }),
    );
    if (!res.ok || !res.data) return fail(res.error ?? "Gemini API error", t0, "api");
    const c = res.data.candidates?.[0];
    const text = (c?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("").trim();
    // Grounding links are Google redirect URLs; the title (or domain) names the site that was read.
    const cites = (c?.groundingMetadata?.groundingChunks ?? []).flatMap((ch) => {
      const w = ch.web;
      if (!w) return [];
      const dom = w.domain ?? (w.title && DOMAIN_RE.test(w.title) ? w.title : undefined);
      const redirect = !w.uri || /vertexaisearch\.cloud\.google\.com|grounding-api-redirect/.test(w.uri);
      const url = redirect ? (dom ? `https://${dom.replace(/^www\./, "")}/` : undefined) : w.uri;
      return url ? [{ url, title: w.title }] : [];
    });
    const grounded = (c?.groundingMetadata?.webSearchQueries?.length ?? 0) > 0;
    const u = res.data.usageMetadata ?? {};
    const cost =
      (u.promptTokenCount ?? 0) * PRICES.geminiFlash.in +
      ((u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)) * PRICES.geminiFlash.out +
      (grounded ? PRICES.geminiFlash.grounding : 0);
    return {
      ok: !!text,
      answerText: text,
      citations: dedupeCitations(cites),
      model: res.data.modelVersion ?? env.GEMINI_MODEL,
      collectedVia: "api",
      latencyMs: Date.now() - t0,
      costUsd: cost,
      error: text ? undefined : `empty answer${c?.finishReason ? ` (${c.finishReason})` : ""}`,
    };
  },
};

/* ---------------- Google AI Overviews via SerpApi (when DataForSEO is not available) ---------------- */

type SerpApiAio = {
  page_token?: string;
  error?: string;
  text_blocks?: { type?: string; snippet?: string; title?: string; list?: { title?: string; snippet?: string }[] }[];
  references?: { title?: string; link?: string; source?: string }[];
};
type SerpApiResp = { error?: string; ai_overview?: SerpApiAio };

function aioText(a: SerpApiAio) {
  return (a.text_blocks ?? [])
    .map((b) =>
      b.type === "list"
        ? (b.list ?? []).map((i) => `- ${[i.title, i.snippet].filter(Boolean).join(": ")}`).join("\n")
        : [b.title, b.snippet].filter(Boolean).join("\n"),
    )
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

const serpapiAio: EngineAdapter = {
  id: "google_aio",
  label: ENGINE_LABELS.google_aio.label,
  shortLabel: ENGINE_LABELS.google_aio.short,
  maxConcurrency: 5,
  available: () => has.serpapi,
  async run(prompt, opts) {
    const t0 = Date.now();
    const q = new URLSearchParams({ engine: "google", q: prompt, gl: (opts.countryCode ?? "US").toLowerCase(), hl: opts.languageCode ?? "en", location: "United States" });
    q.set("api_key", env.SERPAPI_API_KEY!);
    const first = await withSlot("serpapi", 5, () => fetchJson<SerpApiResp>(`https://serpapi.com/search.json?${q}`, { timeoutMs: 90_000 }));
    if (!first.ok || !first.data || first.data.error) return fail(first.data?.error ?? first.error ?? "SerpApi error", t0, "serp");
    let aio = first.data.ai_overview;
    let searches = 1;
    // Some overviews load separately and need a second request with the page token.
    if (aio?.page_token && !aio.text_blocks?.length) {
      const q2 = new URLSearchParams({ engine: "google_ai_overview", page_token: aio.page_token });
      q2.set("api_key", env.SERPAPI_API_KEY!);
      const second = await withSlot("serpapi", 5, () => fetchJson<SerpApiResp>(`https://serpapi.com/search.json?${q2}`, { timeoutMs: 90_000 }));
      searches++;
      if (second.ok && second.data?.ai_overview) aio = second.data.ai_overview;
    }
    const cost = searches * PRICES.serpapiPerSearch;
    const text = aio ? aioText(aio) : "";
    if (!text) return { ok: true, noResult: true, answerText: "", citations: [], model: "serpapi", collectedVia: "serp", latencyMs: Date.now() - t0, costUsd: cost };
    return {
      ok: true,
      answerText: text,
      citations: dedupeCitations((aio?.references ?? []).map((r) => ({ url: r.link, title: r.title }))),
      model: "serpapi",
      collectedVia: "serp",
      latencyMs: Date.now() - t0,
      costUsd: cost,
    };
  },
};

/* ---------------- Context.dev Answers ("live web answer") ---------------- */

const contextAnswer: EngineAdapter = {
  id: "web_answer",
  label: ENGINE_LABELS.web_answer.label,
  shortLabel: ENGINE_LABELS.web_answer.short,
  maxConcurrency: 5,
  available: () => has.contextdev,
  async run(prompt, opts) {
    const t0 = Date.now();
    const r = await webAnswer(
      `A buyer asks: "${prompt}". Research the live web and answer as a helpful assistant would: recommend the best specific options (companies or products) with a one-sentence reason each.`,
      { reportId: opts.reportId },
    );
    if (!r?.json_content) return fail("Context.dev answer failed", t0, "api");
    const rec = r.json_content.recommended ?? [];
    const text =
      (r.json_content.answer ?? "") +
      (rec.length ? "\n\n" + rec.map((x, i) => `${i + 1}. ${x.name}${x.reason ? ` — ${x.reason}` : ""}`).join("\n") : "");
    const sources = (r.sources ?? []).map((s) => (typeof s === "string" ? { url: s } : s));
    return {
      ok: !!text.trim(),
      answerText: text,
      citations: dedupeCitations(sources),
      collectedVia: "api",
      latencyMs: Date.now() - t0,
      costUsd: 0, // already logged by the Context.dev client
    };
  },
};

/* ---------------- Registry ---------------- */

const REAL: Record<EngineId, EngineAdapter> = {
  chatgpt_app: dfsLlmAdapter("chatgpt_app", "chat_gpt"),
  gemini_app: dfsLlmAdapter("gemini_app", "gemini"),
  google_aio: googleAio,
  perplexity_api: perplexity,
  claude_api: claude,
  chatgpt_api: chatgptApi,
  gemini_api: geminiApi,
  web_answer: contextAnswer,
};

/**
 * Fallbacks, used both when the primary has no key and when it fails at run time
 * (e.g. the DataForSEO balance runs out mid-report). AI Overviews can come from SerpApi instead.
 */
const FALLBACK: Partial<Record<EngineId, EngineAdapter>> = { chatgpt_app: chatgptApi, gemini_app: geminiApi, google_aio: serpapiAio };

/** Errors that mean "this provider won't work for a while": skip it for 15 minutes instead of paying for retries. */
const HARD_FAIL = /balance|fund|payment|credit|insufficient|quota|40[123]\b|40200|unauthori[sz]ed|forbidden|invalid api key/i;
const breaker = new Map<string, number>();

function withRuntimeFallback(primary: EngineAdapter, backup: EngineAdapter): EngineAdapter {
  return {
    ...primary,
    async run(prompt, opts) {
      const skip = (breaker.get(primary.id) ?? 0) > Date.now();
      if (!skip) {
        const r = await primary.run(prompt, opts);
        if (r.ok) return r;
        if (r.error && HARD_FAIL.test(r.error)) {
          breaker.set(primary.id, Date.now() + 15 * 60_000);
          console.error(`[engine] ${primary.id} disabled for 15 min, using ${backup.id}: ${r.error}`);
        }
        const b = await backup.run(prompt, opts);
        return { ...b, via: backup.id === primary.id ? undefined : backup.id, costUsd: b.costUsd + r.costUsd };
      }
      const b = await backup.run(prompt, opts);
      return { ...b, via: backup.id === primary.id ? undefined : backup.id };
    },
  };
}

/** In production an engine without any provider is reported as unavailable (free re-run), never faked with demo data. */
function unavailableAdapter(id: EngineId): EngineAdapter {
  return {
    id,
    label: ENGINE_LABELS[id].label,
    shortLabel: ENGINE_LABELS[id].short,
    maxConcurrency: 10,
    available: () => true,
    async run() {
      return fail("Engine temporarily unavailable (no data provider configured)", Date.now(), "api");
    },
  };
}

export type ResolvedEngine = { requested: EngineId; adapter: EngineAdapter; demo: boolean };

export function resolveEngine(id: EngineId): ResolvedEngine | null {
  if (env.DEMO_MODE !== "force") {
    const a = REAL[id];
    const fb = FALLBACK[id];
    const fbOk = !!fb && fb.available();
    if (a.available()) return { requested: id, adapter: fbOk && fb !== a ? withRuntimeFallback(a, fb!) : a, demo: false };
    if (fbOk) return { requested: id, adapter: fb!, demo: false };
    if (env.DEMO_MODE === "off") return null;
    if (isProd) return { requested: id, adapter: unavailableAdapter(id), demo: false };
  }
  return { requested: id, adapter: demoAdapter(id), demo: true };
}

function demoAdapter(id: EngineId): EngineAdapter {
  return {
    id,
    label: ENGINE_LABELS[id].label,
    shortLabel: ENGINE_LABELS[id].short,
    maxConcurrency: 50,
    available: () => true,
    async run(prompt: string, opts: RunOpts) {
      return demoAnswer(id, prompt, opts);
    },
  };
}
