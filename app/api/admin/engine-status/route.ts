import type { NextRequest } from "next/server";
import { adminApiAuth } from "@/lib/admin-api";
import { has } from "@/lib/env";
import { resolveEngine } from "@/lib/engines/adapters";
import { ENGINE_LABELS, type EngineId } from "@/lib/engines/types";

/**
 * Admin-only: which provider each engine will use right now. Open after signing in at /admin (or with the admin bearer).
 * ?probe=1 also asks every engine one tiny question for real (a few cents) and returns each one's error, so a silently
 * failing provider shows up.
 */
export async function GET(req: NextRequest) {
  const denied = await adminApiAuth(req);
  if (denied) return denied;
  const probe = req.nextUrl.searchParams.get("probe") === "1";
  const ids: EngineId[] = ["chatgpt_app", "gemini_app", "perplexity_api", "claude_api", "google_aio", "web_answer"];
  const plan: Record<string, string> = {
    chatgpt_app: has.dataforseo ? `DataForSEO (ChatGPT app)${has.openai ? ", falls back to OpenAI API" : ", no fallback (set OPENAI_API_KEY)"}` : has.openai ? "OpenAI API" : "NOT CONFIGURED",
    gemini_app: has.dataforseo ? `DataForSEO (Gemini app)${has.gemini ? ", falls back to Gemini API" : ", no fallback (set GEMINI_API_KEY)"}` : has.gemini ? "Gemini API + Google Search" : "NOT CONFIGURED",
    google_aio: has.dataforseo ? `DataForSEO SERP${has.serpapi ? ", falls back to SerpApi" : ""}` : has.serpapi ? "SerpApi" : "NOT CONFIGURED (shown as temporarily unavailable)",
    perplexity_api: has.perplexity ? "Perplexity API" : "NOT CONFIGURED",
    claude_api: has.anthropic ? "Anthropic API" : "NOT CONFIGURED",
    web_answer: has.contextdev ? "Context.dev" : "NOT CONFIGURED",
  };
  const engines = await Promise.all(
    ids.map(async (id) => {
      const r = resolveEngine(id);
      const row: Record<string, unknown> = { engine: ENGINE_LABELS[id].label, provider: plan[id], demo: r?.demo ?? null };
      if (probe && r && !r.demo) {
        const res = await r.adapter
          .run("Name three popular CRM tools for small businesses. One short sentence.", { reportId: "probe", countryCode: "US", languageCode: "en", locationCode: 2840 })
          .catch((e: unknown) => ({ ok: false, error: String(e), answerText: "", via: undefined, model: undefined, latencyMs: 0, citations: [] }));
        row.probe = { ok: res.ok, error: res.error?.slice(0, 400) ?? null, via: res.via ?? null, model: res.model ?? null, latencyMs: res.latencyMs, citations: res.citations.length, answer: res.answerText.slice(0, 160) };
      }
      return row;
    }),
  );
  return Response.json(
    { engines, keys: { dataforseo: has.dataforseo, openai: has.openai, gemini: has.gemini, serpapi: has.serpapi, perplexity: has.perplexity, anthropic: has.anthropic, contextdev: has.contextdev } },
    { headers: { "cache-control": "no-store" } },
  );
}
