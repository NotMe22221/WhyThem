import { isAdmin } from "@/lib/session";
import { has } from "@/lib/env";
import { resolveEngine } from "@/lib/engines/adapters";
import { ENGINE_LABELS, type EngineId } from "@/lib/engines/types";

/** Admin-only: which provider each engine will use right now (no API calls are made). Open after signing in at /admin. */
export async function GET() {
  if (!(await isAdmin())) return new Response("Not found", { status: 404 });
  const ids: EngineId[] = ["chatgpt_app", "gemini_app", "perplexity_api", "claude_api", "google_aio", "web_answer"];
  const plan: Record<string, string> = {
    chatgpt_app: has.dataforseo ? `DataForSEO (ChatGPT app)${has.openai ? ", falls back to OpenAI API" : ", no fallback (set OPENAI_API_KEY)"}` : has.openai ? "OpenAI API" : "NOT CONFIGURED",
    gemini_app: has.dataforseo ? `DataForSEO (Gemini app)${has.gemini ? ", falls back to Gemini API" : ", no fallback (set GEMINI_API_KEY)"}` : has.gemini ? "Gemini API + Google Search" : "NOT CONFIGURED",
    google_aio: has.dataforseo ? `DataForSEO SERP${has.serpapi ? ", falls back to SerpApi" : ""}` : has.serpapi ? "SerpApi" : "NOT CONFIGURED (shown as temporarily unavailable)",
    perplexity_api: has.perplexity ? "Perplexity API" : "NOT CONFIGURED",
    claude_api: has.anthropic ? "Anthropic API" : "NOT CONFIGURED",
    web_answer: has.contextdev ? "Context.dev" : "NOT CONFIGURED",
  };
  const engines = ids.map((id) => {
    const r = resolveEngine(id);
    return { engine: ENGINE_LABELS[id].label, provider: plan[id], demo: r?.demo ?? null };
  });
  return Response.json(
    { engines, keys: { dataforseo: has.dataforseo, openai: has.openai, gemini: has.gemini, serpapi: has.serpapi, perplexity: has.perplexity, anthropic: has.anthropic, contextdev: has.contextdev } },
    { headers: { "cache-control": "no-store" } },
  );
}
