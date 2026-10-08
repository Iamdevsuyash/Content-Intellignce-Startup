import { retryAfter } from "../quota";
import { AIProviderError, type AICompletionRequest, type AICompletionResult, type AIProvider, type ResolvedProviderConfig } from "../types";

/**
 * Reasoning models (GPT-5 family, o-series) reject any temperature but the default (400 error),
 * and their reasoning tokens count against `max_completion_tokens`, so a small cap can leave an
 * empty answer. `req.maxTokens` means visible output for every provider, so they get headroom.
 */
export const OPENAI_REASONING_HEADROOM = 8192;

/** gpt-5*, o1/o3/o4*; not the chat variants (`gpt-5-chat-latest`), which behave like GPT-4o. */
export function isOpenAIReasoningModel(model: string) {
  const id = model.toLowerCase();
  return (/^gpt-5/.test(id) || /^o\d/.test(id)) && !id.includes("-chat");
}

/** OpenAI Chat Completions API (also works for any OpenAI-compatible endpoint via baseUrl). */
export const openaiProvider: AIProvider = {
  name: "openai",
  async complete(req: AICompletionRequest, cfg: ResolvedProviderConfig): Promise<AICompletionResult> {
    if (!cfg.apiKey) throw new AIProviderError("Missing OpenAI API key", "openai", 401);
    const started = Date.now();
    const reasoning = isOpenAIReasoningModel(cfg.model);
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
        ...(reasoning
          ? // Low effort: these are short copywriting and review tasks, and reasoning is billed.
            { reasoning_effort: "low", max_completion_tokens: (req.maxTokens ?? 2048) + OPENAI_REASONING_HEADROOM }
          : { temperature: req.temperature ?? 0.7, max_completion_tokens: req.maxTokens ?? 2048 }),
        ...(req.json ? { response_format: { type: "json_object" } } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new AIProviderError(`OpenAI ${res.status}: ${body.slice(0, 300)}`, "openai", res.status, res.status === 429 || res.status >= 500, res.status === 429 ? retryAfter(res) : undefined);
    }
    const data = (await res.json()) as {
      choices: { message: { content: string | null }; finish_reason?: string }[];
      usage?: { prompt_tokens: number; completion_tokens: number; completion_tokens_details?: { reasoning_tokens?: number } };
    };
    if (req.json && data.choices[0]?.finish_reason === "length") {
      const thought = data.usage?.completion_tokens_details?.reasoning_tokens ?? 0;
      throw new AIProviderError(`OpenAI output truncated at max_completion_tokens (${thought} reasoning tokens)`, "openai", undefined, false);
    }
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
