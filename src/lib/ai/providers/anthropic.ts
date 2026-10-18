import { retryAfter } from "../quota";
import { AIProviderError, type AICompletionRequest, type AICompletionResult, type AIProvider, type ResolvedProviderConfig } from "../types";

/** Anthropic Messages API via fetch — no SDK dependency so keys/models can be swapped freely. */
export const anthropicProvider: AIProvider = {
  name: "anthropic",
  async complete(req: AICompletionRequest, cfg: ResolvedProviderConfig): Promise<AICompletionResult> {
    if (!cfg.apiKey) throw new AIProviderError("Missing Anthropic API key", "anthropic", 401);
    const started = Date.now();
    const system = req.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const messages: { role: string; content: string | object[] }[] = req.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role,
        content: m.images?.length
          ? [...m.images.map((i) => ({ type: "image", source: { type: "base64", media_type: i.mimeType, data: i.data } })), { type: "text", text: m.content }]
          : m.content,
      }));
    // No assistant prefill ("{"): Claude 4.6 and later reject a conversation that ends with an
    // assistant turn. An instruction keeps the reply to the JSON, and `extractJson` tolerates prose.
    const instructions = [system, req.json ? "Reply with the JSON object only, without code fences or commentary." : ""].filter(Boolean).join("\n\n");

    const res = await fetch(`${cfg.baseUrl ?? "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      signal: req.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": cfg.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: req.maxTokens ?? 2048,
        temperature: req.temperature ?? 0.7,
        system: instructions || undefined,
        messages,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new AIProviderError(`Anthropic ${res.status}: ${body.slice(0, 300)}`, "anthropic", res.status, res.status === 429 || res.status >= 500, res.status === 429 ? retryAfter(res) : undefined);
    }
    const data = (await res.json()) as {
      content: { type: string; text?: string }[];
      usage?: { input_tokens: number; output_tokens: number };
    };
    const text = data.content.filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
    return {
      text,
      provider: "anthropic",
      model: cfg.model,
      mock: false,
      latencyMs: Date.now() - started,
      usage: { inputTokens: data.usage?.input_tokens, outputTokens: data.usage?.output_tokens },
    };
  },
};
