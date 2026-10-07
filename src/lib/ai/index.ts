/**
 * Sitare AI service layer — reusable, provider-agnostic services.
 * Each service takes a WorkspaceContext, calls the configured LLM (Claude / Gemini / OpenAI)
 * through the provider abstraction, validates the JSON with Zod, and falls back to a deterministic
 * mock when no key is configured or the provider fails.
 */
export { analyzeContent, analyzePost } from "./services/analyze-content";
export { discoverTrends } from "./services/discover-trends";
export { matchTrends, type TrendCandidate } from "./services/match-trends";
export { generateContentIdeas } from "./services/generate-content";
export { predictPerformance, type Prediction } from "./services/predict-performance";
export { analyzeCompetitors } from "./services/analyze-competitors";
export { generateContentStrategy } from "./services/generate-strategy";
export { optimizeContent } from "./services/optimize-content";
export { strategistChat, STRATEGIST_SUGGESTIONS } from "./services/strategist-chat";
export { loadWorkspaceContext, type WorkspaceContext } from "./context";
export { describeConfig, overridesFromHeaders, AI_HEADERS, type AIRequestOverrides } from "./config";
export type { AITaskResult } from "./client";
export * from "./schemas";
