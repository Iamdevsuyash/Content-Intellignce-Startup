import { z } from "zod";
import { CALENDAR_STATUSES, CONTENT_CATEGORIES, CONTENT_FORMATS, PLATFORMS, TONES } from "@/lib/types";

/* ---------------------------------- shared enums ---------------------------------- */
export const platformSchema = z.enum(PLATFORMS as [string, ...string[]]);
export const formatSchema = z.enum(CONTENT_FORMATS as [string, ...string[]]);
export const categorySchema = z.enum(CONTENT_CATEGORIES as [string, ...string[]]);
export const toneSchema = z.enum(TONES as [string, ...string[]]);
export const statusSchema = z.enum(CALENDAR_STATUSES as [string, ...string[]]);

/* ---------------------------------- analyzeContent ---------------------------------- */
export const insightSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  impact: z.enum(["high", "medium", "low"]),
  metric: z.string().optional(),
  delta: z.number().optional(),
  category: z.enum(["performance", "timing", "format", "audience", "trend", "competitor"]),
});
export const actionSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  effort: z.enum(["low", "medium", "high"]),
  expectedLift: z.string(),
  href: z.string().optional(),
});
export const contentAnalysisSchema = z.object({
  summary: z.string(),
  insights: z.array(insightSchema).min(1),
  actions: z.array(actionSchema).min(1),
  contentScore: z.number().min(0).max(100),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
});
export type ContentAnalysis = z.infer<typeof contentAnalysisSchema>;

/* ---------------------------------- single post analysis ---------------------------------- */
export const postAnalysisSchema = z.object({
  verdict: z.string(),
  whyItWorked: z.array(z.string()),
  whatToImprove: z.array(z.string()),
  repurposeIdeas: z.array(z.string()),
  score: z.number().min(0).max(100),
});
export type PostAnalysis = z.infer<typeof postAnalysisSchema>;

/* ---------------------------------- discoverTrends ---------------------------------- */
export const trendIdeaSchema = z.object({
  trendId: z.string(),
  ideas: z.array(
    z.object({
      title: z.string(),
      hook: z.string(),
      format: formatSchema,
      whyNow: z.string(),
    }),
  ),
});
export const trendDiscoverySchema = z.object({
  headline: z.string(),
  recommendations: z.array(trendIdeaSchema),
});
export type TrendDiscovery = z.infer<typeof trendDiscoverySchema>;

/* ---------------------------------- matchTrends ---------------------------------- */
export const trendMatchSchema = z.object({
  matches: z.array(
    z.object({
      id: z.string(),
      relevance: z.number().min(0).max(100),
      safe: z.boolean(),
      safetyReason: z.string().optional(),
      name: z.string().min(1),
      angle: z.string(),
      contentIdeas: z.array(z.string()).max(5),
      /** The same name, angle and ideas in Hinglish, when asked for; a malformed block is dropped, not fatal. */
      hinglish: z.object({ name: z.string().min(1), angle: z.string().min(1), contentIdeas: z.array(z.string()).max(5) }).optional().catch(undefined),
      hashtags: z.array(z.string()).max(8).default([]),
      platforms: z.array(platformSchema).default([]),
    }),
  ),
});
export type TrendMatch = z.infer<typeof trendMatchSchema>;

/* ---------------------------------- generateContentIdeas ---------------------------------- */
export const generateInputSchema = z.object({
  industry: z.string().min(2),
  platform: platformSchema,
  contentType: formatSchema,
  audience: z.string().min(2).max(200),
  tone: toneSchema,
  topic: z.string().max(300).optional(),
  brandName: z.string().max(100).optional(),
  location: z.string().max(100).optional(),
});
export type GenerateInput = z.infer<typeof generateInputSchema>;

export const generatedContentSchema = z.object({
  hook: z.string(),
  idea: z.string(),
  script: z.string(),
  scenes: z.array(z.object({ scene: z.number(), duration: z.string(), visual: z.string(), audio: z.string() })),
  caption: z.string(),
  hashtags: z.array(z.string()).min(3),
  cta: z.string(),
  predictedScore: z.number().min(0).max(100),
  alternativeHooks: z.array(z.string()).min(2),
});
export type GeneratedContent = z.infer<typeof generatedContentSchema>;

/* ---------------------------------- predictPerformance ---------------------------------- */
export const predictInputSchema = z.object({
  idea: z.string().min(5).max(1000),
  hook: z.string().max(300).optional(),
  platform: platformSchema,
  format: formatSchema,
  category: categorySchema.optional(),
  postingHour: z.number().int().min(0).max(23).optional(),
  postingDay: z.number().int().min(0).max(6).optional(),
});
export type PredictInput = z.infer<typeof predictInputSchema>;

export const predictionNarrativeSchema = z.object({
  summary: z.string(),
  improvedHook: z.string(),
  improvements: z.array(z.string()).min(1),
  risks: z.array(z.string()),
});
export type PredictionNarrative = z.infer<typeof predictionNarrativeSchema>;

/* ---------------------------------- analyzeCompetitors ---------------------------------- */
export const competitorAnalysisSchema = z.object({
  summary: z.string(),
  yourPosition: z.string(),
  gaps: z.array(
    z.object({
      topic: z.string(),
      description: z.string(),
      opportunity: z.enum(["high", "medium", "low"]),
      competitorsDoingIt: z.array(z.string()),
      suggestedContent: z.string(),
    }),
  ),
  threats: z.array(z.string()),
  advantages: z.array(z.string()),
  recommendations: z.array(z.string()),
});
export type CompetitorAnalysis = z.infer<typeof competitorAnalysisSchema>;

/* ---------------------------------- generateContentStrategy ---------------------------------- */
export const strategyInputSchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days: z.number().int().min(7).max(31).default(30),
  postsPerWeek: z.number().int().min(2).max(14).default(5),
  goals: z.array(z.string()).optional(),
  platforms: z.array(platformSchema).optional(),
});
export type StrategyInput = z.infer<typeof strategyInputSchema>;

export const strategyPlanSchema = z.object({
  theme: z.string(),
  pillars: z.array(z.object({ name: z.string(), share: z.number(), why: z.string() })),
  weeklyCadence: z.string(),
  items: z.array(
    z.object({
      date: z.string(),
      time: z.string(),
      title: z.string(),
      platform: platformSchema,
      format: formatSchema,
      category: categorySchema,
      hook: z.string(),
      notes: z.string().optional(),
      predictedScore: z.number().min(0).max(100),
      source: z.enum(["ai", "trend"]).default("ai"),
    }),
  ),
});
export type StrategyPlan = z.infer<typeof strategyPlanSchema>;

/* ---------------------------------- optimizeContent ---------------------------------- */
export const optimizeInputSchema = z.object({
  content: z.string().min(5).max(3000),
  platform: platformSchema,
  goal: z.enum(["reach", "engagement", "saves", "conversions"]).default("engagement"),
});
export const optimizedContentSchema = z.object({
  optimized: z.string(),
  changes: z.array(z.object({ what: z.string(), why: z.string() })),
  hookOptions: z.array(z.string()).min(2),
  hashtags: z.array(z.string()),
  scoreBefore: z.number(),
  scoreAfter: z.number(),
});
export type OptimizedContent = z.infer<typeof optimizedContentSchema>;

/* ---------------------------------- strategist chat ---------------------------------- */
export const chatInputSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(30),
});
export type ChatInput = z.infer<typeof chatInputSchema>;
