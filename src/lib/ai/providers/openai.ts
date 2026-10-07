import { AIProviderError, type AICompletionRequest, type AICompletionResult, type AIProvider, type ResolvedProviderConfig } from "../types";

/** OpenAI Chat Completions API (also works for any OpenAI-compatible endpoint via baseUrl). */
export const openaiProvider: AIProvider = {
  name: "openai",
  async complete(req: AICompletionRequest, cfg: ResolvedProviderConfig): Promise<AICompletionResult> {
    if (!cfg.apiKey) throw new AIProviderError("Missing OpenAI API key", "openai", 401);
    const started = Date.now();
    const res = await fetch(`${cfg.baseUrl ?? "https://api.openai.com/v1"}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
      signal: req.signal,
      body: JSON.stringify({
        model: cfg.model,
        messages: req.messages.map((m) =>
          m.images?.length
            ? { role: m.role, content: [{ type: "text", text: m.content }, ...m.images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mimeType};base64,${i.data}` } }))] }
            : { role: m.role, content: m.content },
        ),
        temperature: req.temperature ?? 0.7,
        max_completion_tokens: req.maxTokens ?? 2048,
        ...(req.json ? { response_format: { type: "json_object" } } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new AIProviderError(`OpenAI ${res.status}: ${body.slice(0, 300)}`, "openai", res.status, res.status === 429 || res.status >= 500);
    }
    const data = (await res.json()) as {
      choices: { message: { content: string | null } }[];
      usage?: { prompt_tokens: number; completion_tokens: number };
    };
    return {
      text: data.choices[0]?.message?.content ?? "",
      provider: "openai",
      model: cfg.model,
      mock: false,
      latencyMs: Date.now() - started,
      usage: { inputTokens: data.usage?.prompt_tokens, outputTokens: data.usage?.completion_tokens },
    };
  },
};
