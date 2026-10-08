/**
 * List-price estimates for LLM calls, used for per-generation cost tracking. Prices are USD per
 * million tokens and matched by model-id prefix (longest match wins); update them when providers
 * change pricing. Unknown models return undefined rather than a guess.
 */
const PRICES: { prefix: string; input: number | null; output: number | null }[] = [
  { prefix: "claude-opus", input: 5, output: 25 },
  { prefix: "claude-sonnet", input: 3, output: 15 },
  { prefix: "claude-haiku", input: 1, output: 5 },
  { prefix: "gpt-5-nano", input: 0.05, output: 0.4 },
  { prefix: "gpt-5-mini", input: 0.25, output: 2 },
  { prefix: "gpt-5", input: 1.25, output: 10 },
  { prefix: "gpt-4o-mini", input: 0.15, output: 0.6 },
  { prefix: "gpt-4o", input: 2.5, output: 10 },
  { prefix: "gemini-2.5-flash-lite", input: 0.1, output: 0.4 },
  { prefix: "gemini-2.5-flash", input: 0.3, output: 2.5 },
  { prefix: "gemini-2.5-pro", input: 1.25, output: 10 },
  // Gemini 3.x (list prices checked 2026-10-07; Google marks them valid until 2026-12-31).
  { prefix: "gemini-3-flash", input: 0.5, output: 3 },
  { prefix: "gemini-3.1-flash-lite", input: 0.25, output: 1.5 },
  { prefix: "gemini-3.1-pro", input: 2, output: 12 },
  { prefix: "gemini-3.5-flash", input: 1.5, output: 9 },
  // No published price found; null keeps it from matching the more expensive model above.
  { prefix: "gemini-3.5-flash-lite", input: null, output: null },
];

export function estimateLLMCostUsd(model: string, usage?: { inputTokens?: number; outputTokens?: number }): number | undefined {
  if (!usage || (usage.inputTokens == null && usage.outputTokens == null)) return undefined;
  const id = model.toLowerCase().replace(/^models\//, "");
  const price = PRICES.filter((p) => id.startsWith(p.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  if (!price || price.input == null || price.output == null) return undefined;
  return ((usage.inputTokens ?? 0) * price.input + (usage.outputTokens ?? 0) * price.output) / 1_000_000;
}
