/**
 * Content generation pipeline — stages run in `GENERATION_STAGES` order (see `@/lib/types`).
 * Each stage is a plain async function that takes the previous stages' outputs and returns
 * schema-valid output plus provider metadata; the orchestrator (Step 6) persists them in
 * `ContentGeneration.stages`.
 */
import "server-only";

export { runScriptStage, mockScript } from "./stages/script";
export { runStoryboardStage, buildStoryboard, buildBackgroundPrompt, type StoryboardStageInput } from "./stages/storyboard";
export {
  runAssetSelectionStage,
  rankAssets,
  ruleChoice,
  isSceneAsset,
  slotFit,
  type AssetSelectionStageInput,
  type AssetSelectionResult,
} from "./stages/asset-selection";
export type { StageOptions } from "./stages/options";
export * from "./schemas";
export { runQualityCheckStage, deterministicChecks, buildReport, type QualityReport, type QcIssue } from "./stages/quality-check";
export { composePost, composerSupports } from "./compose/render";
export {
  createGenerationJob,
  createRegeneration,
  runGeneration,
  failIfStale,
  generationScript,
  MAX_QC_RETRIES,
  type CompositionOutput,
  type ImageGenerationOutput,
} from "./orchestrator";
