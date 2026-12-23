export type EngineId =
  | "chatgpt_app" // DataForSEO LLM Scraper (ChatGPT consumer UI)
  | "gemini_app" // DataForSEO LLM Scraper (Gemini consumer UI)
  | "perplexity_api" // Perplexity Agent API, perplexity/sonar + web_search
  | "claude_api" // Anthropic Messages API, claude-haiku-5-5 + web_search
  | "google_aio" // Google AI Overviews via DataForSEO SERP (or SerpApi)
  | "chatgpt_api" // OpenAI Responses API + web_search (fallback / API label)
  | "gemini_api" // Gemini API + Google Search grounding (fallback for gemini_app)
  | "web_answer"; // Context.dev /web/answers (fast)

export interface EngineCitation {
  url: string;
  title?: string;
  domain: string;
  citedText?: string;
}

export interface EngineResult {
  ok: boolean;
  noResult?: boolean;
  answerText: string;
  citations: EngineCitation[];
  model?: string;
  collectedVia: "app_scraper" | "api" | "serp" | "demo";
  /** Set when a fallback adapter produced this answer (the primary failed at run time). */
  via?: EngineId;
  latencyMs: number;
  costUsd: number;
  error?: string;
}

export interface RunOpts {
  reportId: string;
  locationCode?: number; // DataForSEO location code (2840 = US)
  countryCode?: string; // "US"
  languageCode?: string; // "en"
  demoContext?: DemoContext;
  seed?: string;
}

export interface DemoContext {
  target: { name: string; domain: string };
  competitors: { name: string; domain: string }[];
}

export interface EngineAdapter {
  id: EngineId;
  label: string;
  shortLabel: string;
  maxConcurrency: number;
  available(): boolean;
  run(prompt: string, opts: RunOpts): Promise<EngineResult>;
}

export const ENGINE_LABELS: Record<EngineId, { label: string; short: string; via: string }> = {
  chatgpt_app: { label: "ChatGPT (app)", short: "ChatGPT", via: "Consumer app, collected via DataForSEO" },
  gemini_app: { label: "Gemini (app)", short: "Gemini", via: "Consumer app, collected via DataForSEO" },
  perplexity_api: { label: "Perplexity (API)", short: "Perplexity", via: "Perplexity Agent API, sonar + web search" },
  claude_api: { label: "Claude (API)", short: "Claude", via: "Anthropic API, Claude Haiku + web search" },
  google_aio: { label: "Google AI Overviews", short: "AI Overviews", via: "Google results page, collected via DataForSEO" },
  chatgpt_api: { label: "ChatGPT (API)", short: "ChatGPT", via: "OpenAI Responses API + web search" },
  gemini_api: { label: "Gemini (API)", short: "Gemini", via: "Google Gemini API with Google Search grounding" },
  web_answer: { label: "Live web answer (Context.dev)", short: "Web answer", via: "Context.dev Answers API" },
};
