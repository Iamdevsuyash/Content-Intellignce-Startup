import { parseGeminiRateLimit } from "../quota";
import { AIProviderError, type AICompletionRequest, type AICompletionResult, type AIProvider, type ResolvedProviderConfig } from "../types";

/**
 * Gemini 2.5 and later think before answering, and thinking tokens count against
 * maxOutputTokens: a 1000-token cap on gemini-3.5-flash left ~30 tokens of truncated JSON.
 * `req.maxTokens` means visible output for every provider, so thinking models get this much on top.
 */
export const GEMINI_THINKING_HEADROOM = 8192;

/** Everything except explicitly older versions (1.x, 2.0), so aliases like gemini-flash-latest get headroom too. */
export function isGeminiThinkingModel(model: string) {
  const m = model.match(/gemini-(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) >= 2.5 : true;
}

/** Google Gemini generateContent API via fetch. */
export const geminiProvider: AIProvider = {
  name: "gemini",
  async complete(req: AICompletionRequest, cfg: ResolvedProviderConfig): Promise<AICompletionResult> {
    if (!cfg.apiKey) throw new AIProviderError("Missing Gemini API key", "gemini", 401);
    const started = Date.now();
    const system = req.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const contents = req.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [...(m.images ?? []).map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.data } })), { text: m.content }],
      }));

    const base = cfg.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta";
    const res = await fetch(`${base}/models/${cfg.model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
      signal: req.signal,
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents,
        generationConfig: {
          temperature: req.temperature ?? 0.7,
          maxOutputTokens: (req.maxTokens ?? 2048) + (isGeminiThinkingModel(cfg.model) ? GEMINI_THINKING_HEADROOM : 0),
          ...(req.json ? { responseMimeType: "application/json" } : {}),
        },
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new AIProviderError(
        `Gemini ${res.status}: ${body.slice(0, 300)}`,
        "gemini",
        res.status,
        res.status === 429 || res.status >= 500,
        res.status === 429 ? parseGeminiRateLimit(body) : undefined,
      );
    }
    const data = (await res.json()) as {
      candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
      /** The model that actually answered, e.g. `gemini-3.5-flash` behind `gemini-flash-latest`. */
      modelVersion?: string;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    const usage = data.usageMetadata;
    if (req.json && data.candidates?.[0]?.finishReason === "MAX_TOKENS") {
      throw new AIProviderError(`Gemini output truncated at maxOutputTokens (${usage?.thoughtsTokenCount ?? 0} thinking tokens)`, "gemini", undefined, false);
    }
    return {
      text,
      provider: "gemini",
      // Aliases (`-latest`) resolve to a dated model; report and price the one that answered.
      model: data.modelVersion?.replace(/^models\//, "") || cfg.model,
      mock: false,
      latencyMs: Date.now() - started,
      // Thinking tokens are billed as output.
      usage: { inputTokens: usage?.promptTokenCount, outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0) || undefined },
    };
  },
};
