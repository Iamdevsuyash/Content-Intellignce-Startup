/** Header names used to pass per-request AI provider overrides (safe to import in the browser). */
export const AI_HEADERS = {
  provider: "x-sitare-ai-provider",
  model: "x-sitare-ai-model",
  apiKey: "x-sitare-ai-key",
  baseUrl: "x-sitare-ai-base-url",
} as const;
