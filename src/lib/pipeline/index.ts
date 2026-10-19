/**
 * Content generation pipeline — stages run in `GENERATION_STAGES` order (see `@/lib/types`) for
 * both formats (image post, short video).
 * Each stage is a plain async function that takes the previous stages' outputs and returns
 * schema-valid output plus provider metadata; the orchestrator (`./orchestrator.ts`) runs them in
 * order, routes quality-check failures back and persists everything in `ContentGeneration.stages`.
 */
import "server-only";

export { runScriptStage, mockScript } from "./stages/script";
export { runStoryboardStage, buildStoryboard, buildBackgroundPrompt, applyScriptToStoryboard, type StoryboardStageInput } from "./stages/storyboard";
export {
  runAssetSelectionStage,
  rankAssets,
  ruleChoice,
  isSceneAsset,
  slotFit,
  type AssetSelectionStageInput,
  type AssetSelectionResult,
} from "./stages/asset-selection";
export { runImageGenerationStage, generationFolder, type ImageGenerationStageInput } from "./stages/image-generation";
export { runCompositionStage, loadSceneImage, type CompositionStageInput } from "./stages/composition";
export { runVideoScriptStage, mockVideoScript } from "./stages/video-script";
export {
  runVideoStoryboardStage,
  buildVideoStoryboard,
  applyScriptToVideoStoryboard,
  planVideoTiming,
  sceneLines,
  type VideoStoryboardStageInput,
} from "./stages/video-storyboard";
export { runVideoCompositionStage, type VideoCompositionStageInput } from "./stages/video-composition";
export { runQualityCheckStage, ruleChecks, mockReview, summarize, languageComplianceChecks, type QualityCheckStageInput } from "./stages/quality-check";
export {
  runGeneration,
  createRegeneration,
  applyScript,
  failIfStale,
  countActiveGenerations,
  RegenerateError,
  MAX_QC_ROUNDS,
  MAX_ACTIVE_PER_WORKSPACE,
  type RunGenerationOptions,
  type RegenerateRequest,
} from "./orchestrator";
export { VideoLimitError, assertVideoAllowed, shouldNarrate, videoLimitsFromEnv } from "./video-limits";
export { composeScene, type ComposedPost, type CompositionReport } from "./compose";
export type { StageOptions } from "./stages/options";
export * from "./schemas";
