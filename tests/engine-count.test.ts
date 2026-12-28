import { describe, expect, it } from "vitest";
import { engineCountLabel } from "@/lib/report-numbers";

describe("engine counts never call live web answers an AI engine", () => {
  it("counts the five engines and names live web separately", () => {
    expect(engineCountLabel(["chatgpt_app", "gemini_app", "perplexity_api", "claude_api", "google_aio", "web_answer"])).toBe("5 AI engines plus live web answers");
  });
  it("counts ChatGPT app and API as one engine", () => {
    expect(engineCountLabel(["chatgpt_app", "chatgpt_api", "perplexity_api"], "engines")).toBe("2 engines");
  });
  it("handles a single engine and web-only runs", () => {
    expect(engineCountLabel(["perplexity_api"])).toBe("1 AI engine");
    expect(engineCountLabel(["web_answer"])).toBe("live web answers");
  });
});
