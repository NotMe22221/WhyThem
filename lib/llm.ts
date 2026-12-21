import "server-only";
import { z } from "zod";
import { env, has } from "@/lib/env";
import { fetchJson, withSlot } from "@/lib/http";
import { logCost, PRICES } from "@/lib/costs";

/**
 * Structured-output helper on the OpenAI Responses API.
 * Returns parsed+validated data, or null when no key is configured / call fails
 * (callers then use their deterministic fallback).
 */
export async function structured<T extends z.ZodType>(opts: {
  schema: T;
  name: string;
  system: string;
  user: string;
  model?: "gpt-5.4-mini" | "gpt-5.4-nano";
  reportId?: string | null;
  maxOutputTokens?: number;
}): Promise<z.infer<T> | null> {
  if (!has.openai) return null;
  const model = opts.model ?? "gpt-5.4-mini";
  const jsonSchema = z.toJSONSchema(opts.schema, { target: "draft-7" }) as Record<string, unknown>;
  delete jsonSchema.$schema;
  const price = model === "gpt-5.4-nano" ? PRICES.openaiNano : PRICES.openaiMini;

  let extra = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await withSlot("openai", 8, () =>
      fetchJson<{
        output?: { type: string; content?: { type: string; text?: string }[] }[];
        output_text?: string;
        usage?: { input_tokens?: number; output_tokens?: number };
      }>("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          instructions: opts.system,
          input: opts.user + extra,
          max_output_tokens: opts.maxOutputTokens ?? 4000,
          text: { format: { type: "json_schema", name: opts.name, schema: jsonSchema, strict: false } },
        }),
        timeoutMs: 120_000,
      }),
    );
    if (!res.ok || !res.data) {
      console.warn(`[llm:${opts.name}]`, res.error);
      return null;
    }
    const u = res.data.usage ?? {};
    await logCost({
      reportId: opts.reportId,
      provider: "openai",
      operation: `llm_${opts.name}`,
      costUsd: (u.input_tokens ?? 0) * price.in + (u.output_tokens ?? 0) * price.out,
    });
    const text =
      res.data.output_text ??
      res.data.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text ??
      "";
    try {
      const parsed = opts.schema.safeParse(JSON.parse(text));
      if (parsed.success) return parsed.data;
      extra = `\n\nYour previous output failed validation: ${parsed.error.message.slice(0, 500)}. Return valid JSON.`;
    } catch {
      extra = "\n\nYour previous output was not valid JSON. Return only valid JSON.";
    }
  }
  return null;
}
