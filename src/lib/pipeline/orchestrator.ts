/**
 * Generation Orchestrator — runs a `ContentGeneration` job through GENERATION_STAGES, persisting
 * every stage record (output, provider, model, cost, latency, attempts) as it goes, so the UI can
 * poll progress and any stage can be regenerated later.
 *
 *  script → storyboard → asset_selection → image_generation → composition → quality_check
 *
 * Quality-check failures route back to the stage that owns the problem (with the error messages
 * as feedback) at most MAX_QC_RETRIES times; after that the best attempt is delivered with its
 * QC report so a human can decide. Regeneration creates a new version that copies the parent's
 * completed stages before `fromStage` and re-runs the rest.
 *
 * Execution is in-process (`after()` in the route). A queue can replace that later without
 * changing this module: it only needs `runGeneration(workspaceId, generationId)`.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import type { AIRequestOverrides } from "@/lib/ai/config";
import { loadWorkspaceContext } from "@/lib/ai/context";
import { generateImage } from "@/lib/ai/image";
import { readImageInfo } from "@/lib/assets/image-info";
import { FILE_EXTENSIONS } from "@/lib/assets/upload";
import { getRepository } from "@/lib/data";
import { getStorage } from "@/lib/storage";
import {
  GENERATION_STAGES,
  type Asset,
  type ContentGeneration,
  type GenerationInput,
  type GenerationStage,
  type StageRecord,
} from "@/lib/types";
import { loadBrandFonts } from "./compose/fonts";
import { composePost, composerSupports, type ComposerImage } from "./compose/render";
import {
  assetSelectionSchema,
  postScriptSchema,
  storyboardSchema,
  TEMPLATE_IMAGE_SLOTS,
  type AssetSelection,
  type PostScript,
  type Storyboard,
} from "./schemas";
import { runAssetSelectionStage } from "./stages/asset-selection";
import { runQualityCheckStage, type QualityReport } from "./stages/quality-check";
import { runScriptStage } from "./stages/script";
import { runStoryboardStage } from "./stages/storyboard";

export const MAX_QC_RETRIES = 2;
/** A running job not updated for this long is treated as dead (process restart, timeout). */
export const STALE_JOB_MS = 5 * 60_000;

export interface ImageGenerationOutput {
  source: "asset" | "generated";
  /** The scene image to compose: the chosen business asset or the stored generated background. */
  assetId: string;
  mock: boolean;
  fallbackReason?: string;
}

export interface CompositionOutput {
  assetId: string;
  width: number;
  height: number;
  contrast: number;
  textColor: string;
  backgroundColor: string;
  fontsUsed: string[];
}

export interface RunOptions {
  overrides?: AIRequestOverrides;
  /** Extra direction for the first re-run stage (e.g. "make the headline shorter"). */
  feedback?: string;
}

/* ------------------------------------------------------------------------------------------ */

export async function createGenerationJob(workspaceId: string, userId: string | null, input: GenerationInput): Promise<ContentGeneration> {
  const repo = await getRepository();
  const stages = Object.fromEntries(GENERATION_STAGES.map((s) => [s, pendingRecord()]));
  return repo.createGeneration(workspaceId, { format: "image_post", input, createdById: userId, stages });
}

/**
 * New version of `parentId` that keeps the parent's completed stages before `fromStage`.
 * The parent stays untouched; its assets are shared, never deleted by the child.
 */
export async function createRegeneration(
  workspaceId: string,
  userId: string | null,
  parentId: string,
  fromStage: GenerationStage,
  inputPatch: Partial<GenerationInput> = {},
): Promise<ContentGeneration> {
  const repo = await getRepository();
  const parent = await repo.getGeneration(workspaceId, parentId);
  if (!parent) throw new Error("Generation not found");
  const from = GENERATION_STAGES.indexOf(fromStage);
  const stages: ContentGeneration["stages"] = {};
  GENERATION_STAGES.forEach((s, i) => {
    const prev = parent.stages[s];
    stages[s] = i < from && prev && (prev.status === "completed" || prev.status === "skipped") ? { ...prev, attempts: 0, costUsd: 0, latencyMs: 0 } : pendingRecord();
  });
  const siblings = await repo.listGenerations(workspaceId, { limit: 200 });
  const version = Math.max(parent.version, ...siblings.filter((g) => g.parentId === parent.id || g.id === parent.id).map((g) => g.version)) + 1;
  return repo.createGeneration(workspaceId, {
    format: parent.format,
    input: { ...parent.input, ...inputPatch },
    createdById: userId,
    parentId: parent.id,
    version,
    stages,
  });
}

function pendingRecord(): StageRecord {
  return { status: "pending", costUsd: 0, latencyMs: 0, attempts: 0 };
}

/** Marks a job that stopped updating as failed so the UI does not poll forever. */
export async function failIfStale(gen: ContentGeneration): Promise<ContentGeneration> {
  if ((gen.status !== "running" && gen.status !== "queued") || Date.now() - Date.parse(gen.updatedAt) < STALE_JOB_MS) return gen;
  const repo = await getRepository();
  const stages = { ...gen.stages };
  if (gen.currentStage && stages[gen.currentStage]) stages[gen.currentStage] = { ...stages[gen.currentStage]!, status: "failed", error: "Timed out" };
  return (
    (await repo.updateGeneration(gen.workspaceId, gen.id, {
      status: "failed",
      stages,
      error: "The generation stopped responding (server restart or timeout). Regenerate to try again.",
    })) ?? gen
  );
}

/* ------------------------------------------------------------------------------------------ */

export async function runGeneration(workspaceId: string, generationId: string, opts: RunOptions = {}): Promise<ContentGeneration> {
  const repo = await getRepository();
  const storage = await getStorage();
  const found = await repo.getGeneration(workspaceId, generationId);
  if (!found) throw new Error("Generation not found");
  const gen: ContentGeneration = found;

  const ctx = await loadWorkspaceContext(workspaceId);
  const { workspace } = ctx;
  const stages: ContentGeneration["stages"] = { ...gen.stages };
  const createdHere = new Set<string>(); // assets this run created — safe to replace on retry
  let assets = await repo.listAssets(workspaceId);
  let feedback = opts.feedback;
  let qcRetries = 0;

  const save = (patch: Parameters<typeof repo.updateGeneration>[2] = {}) =>
    repo.updateGeneration(workspaceId, generationId, { stages, costUsd: totalCost(stages), ...patch });

  const out = <T>(stage: GenerationStage, parse: (v: unknown) => T): T => parse(stages[stage]?.output);

  async function storeImage(bytes: Uint8Array, mimeType: keyof typeof FILE_EXTENSIONS, meta: { description: string; tags: string[]; attribution?: string }): Promise<Asset> {
    const info = readImageInfo(bytes);
    const storagePath = `${workspaceId}/generated/${randomUUID()}.${FILE_EXTENSIONS[mimeType]}`;
    await storage.put(storagePath, bytes, mimeType);
    try {
      const asset = await repo.createAsset(workspaceId, {
        type: "generated",
        source: "generated",
        storagePath,
        mimeType,
        width: info?.width ?? null,
        height: info?.height ?? null,
        bytes: bytes.length,
        description: meta.description,
        tags: meta.tags,
        attribution: meta.attribution ?? null,
      });
      createdHere.add(asset.id);
      assets = [asset, ...assets];
      return asset;
    } catch (err) {
      await storage.delete(storagePath).catch(() => undefined);
      throw err;
    }
  }

  async function discard(assetId: string | undefined) {
    if (!assetId || !createdHere.has(assetId)) return;
    const asset = assets.find((a) => a.id === assetId);
    await repo.deleteAsset(workspaceId, assetId);
    if (asset) await storage.delete(asset.storagePath).catch(() => undefined);
    createdHere.delete(assetId);
    assets = assets.filter((a) => a.id !== assetId);
  }

  async function readAsset(assetId: string | null | undefined): Promise<ComposerImage | null> {
    if (!assetId) return null;
    const asset = assets.find((a) => a.id === assetId) ?? (await repo.getAsset(workspaceId, assetId));
    if (!asset || !composerSupports(asset.mimeType)) return null;
    const bytes = await storage.get(asset.storagePath);
    return bytes ? { bytes, mimeType: asset.mimeType as ComposerImage["mimeType"] } : null;
  }

  /** Runs one stage, recording status, timing and attempts. */
  async function step<T>(stage: GenerationStage, fn: () => Promise<{ output: T; provider?: string; model?: string; costUsd?: number; status?: "completed" | "skipped" }>) {
    const prev = stages[stage];
    const startedAt = new Date().toISOString();
    stages[stage] = { ...pendingRecord(), status: "running", attempts: (prev?.attempts ?? 0) + 1, costUsd: prev?.costUsd ?? 0, startedAt };
    await save({ status: "running", currentStage: stage, error: null });
    const t0 = Date.now();
    try {
      const r = await fn();
      stages[stage] = {
        ...stages[stage]!,
        status: r.status ?? "completed",
        output: r.output,
        provider: r.provider,
        model: r.model,
        costUsd: (stages[stage]!.costUsd ?? 0) + (r.costUsd ?? 0),
        latencyMs: Date.now() - t0,
        completedAt: new Date().toISOString(),
      };
      await save();
      return r.output;
    } catch (err) {
      stages[stage] = { ...stages[stage]!, status: "failed", error: err instanceof Error ? err.message : String(err), latencyMs: Date.now() - t0 };
      throw err;
    }
  }

  const isDone = (s: GenerationStage) => stages[s]?.status === "completed" || stages[s]?.status === "skipped";
  let startIndex = GENERATION_STAGES.findIndex((s) => !isDone(s));
  if (startIndex < 0) startIndex = GENERATION_STAGES.length - 1;

  try {
    while (true) {
      // Reset everything from the restart point so stale outputs are never read.
      for (let i = startIndex; i < GENERATION_STAGES.length; i++) {
        const s = GENERATION_STAGES[i];
        if (stages[s]?.status !== "pending") stages[s] = { ...pendingRecord(), attempts: stages[s]?.attempts ?? 0, costUsd: stages[s]?.costUsd ?? 0, output: stages[s]?.output };
      }

      for (let i = startIndex; i < GENERATION_STAGES.length; i++) {
        const stage = GENERATION_STAGES[i];
        const stageFeedback = i === startIndex ? feedback : undefined;

        if (stage === "script") {
          await step("script", async () => {
            const r = await runScriptStage(ctx, gen.input, { overrides: opts.overrides, feedback: stageFeedback });
            return { output: r.data, provider: r.meta.provider, model: r.meta.model };
          });
        } else if (stage === "storyboard") {
          const script = out("script", (v) => postScriptSchema.parse(v));
          await step("storyboard", async () => {
            const r = await runStoryboardStage({ workspace, input: gen.input, script, assets }, { overrides: opts.overrides, feedback: stageFeedback });
            return { output: r.data, provider: r.meta.provider, model: r.meta.model };
          });
        } else if (stage === "asset_selection") {
          const storyboard = out("storyboard", (v) => storyboardSchema.parse(v));
          await step("asset_selection", async () => {
            const r = await runAssetSelectionStage({ workspace, input: gen.input, storyboard, assets }, { overrides: opts.overrides });
            return { output: r.data, provider: r.meta?.provider ?? "rules", model: r.meta?.model };
          });
        } else if (stage === "image_generation") {
          const storyboard = out("storyboard", (v) => storyboardSchema.parse(v));
          const selection = out("asset_selection", (v) => assetSelectionSchema.parse(v));
          await discard((stages.image_generation?.output as ImageGenerationOutput | undefined)?.assetId);
          await step("image_generation", () => runImageStage(storyboard, selection));
        } else if (stage === "composition") {
          await discard((stages.composition?.output as CompositionOutput | undefined)?.assetId);
          await step("composition", () => runComposition());
        } else if (stage === "quality_check") {
          const script = out("script", (v) => postScriptSchema.parse(v));
          const storyboard = out("storyboard", (v) => storyboardSchema.parse(v));
          const composition = stages.composition?.output as CompositionOutput;
          const report = await step("quality_check", async () => {
            const r = await runQualityCheckStage({ workspace, input: gen.input, script, scene: storyboard.scenes[0], composition }, { overrides: opts.overrides });
            return { output: r.data, provider: r.meta.provider, model: r.meta.model };
          });
          if (!report.passed && report.retryFrom && qcRetries < MAX_QC_RETRIES) {
            qcRetries++;
            feedback = report.feedback;
            startIndex = GENERATION_STAGES.indexOf(report.retryFrom);
            break;
          }
          return finish(report);
        }
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[sitare/pipeline] generation ${generationId} failed:`, message);
    return (await save({ status: "failed", error: message })) ?? gen;
  }

  type StepResult<T> = { output: T; provider?: string; model?: string; costUsd?: number; status?: "completed" | "skipped" };

  async function runImageStage(storyboard: Storyboard, selection: AssetSelection): Promise<StepResult<ImageGenerationOutput>> {
    const scene = storyboard.scenes[0];
    const choice = selection.scenes.find((s) => s.sceneId === scene.id) ?? selection.scenes[0];
    const chosen = choice.source === "asset" && choice.assetId ? assets.find((a) => a.id === choice.assetId) : undefined;
    if (chosen && composerSupports(chosen.mimeType)) {
      return { status: "skipped", output: { source: "asset", assetId: chosen.id, mock: false }, provider: "business-asset" };
    }
    const slot = TEMPLATE_IMAGE_SLOTS[scene.template];
    const img = await generateImage({ prompt: scene.visual.backgroundPrompt, width: slot.width, height: slot.height, palette: workspace.brand.colors, task: "pipeline.image_generation" });
    if (!composerSupports(img.mimeType)) throw new Error(`Image provider returned ${img.mimeType}, which the composer cannot read`);
    const asset = await storeImage(img.bytes, img.mimeType, {
      description: `Generated background: ${scene.visual.description}`.slice(0, 500),
      tags: ["ai-background", gen.id],
    });
    const output: ImageGenerationOutput = {
      source: "generated",
      assetId: asset.id,
      mock: img.mock,
      ...(img.fallbackReason ? { fallbackReason: img.fallbackReason } : {}),
      ...(chosen ? { fallbackReason: `Selected asset is ${chosen.mimeType}; generated a background instead` } : {}),
    };
    return { output, provider: img.provider, model: img.model, costUsd: img.costUsd ?? 0 };
  }

  async function runComposition() {
    const storyboard = out("storyboard", (v) => storyboardSchema.parse(v));
    const selection = out("asset_selection", (v) => assetSelectionSchema.parse(v));
    const imageOut = stages.image_generation?.output as ImageGenerationOutput | undefined;
    const [image, logo, fonts] = await Promise.all([
      readAsset(imageOut?.assetId),
      readAsset(selection.logoAssetId),
      loadBrandFonts(workspace.brand.headingFont, workspace.brand.bodyFont),
    ]);
    const result = await composePost({
      scene: storyboard.scenes[0],
      image,
      logo,
      brand: { name: workspace.name, colors: workspace.brand.colors, headingFont: workspace.brand.headingFont, bodyFont: workspace.brand.bodyFont },
      fonts,
    });
    const script = out("script", (v) => postScriptSchema.parse(v));
    const asset = await storeImage(result.png, "image/png", {
      description: `${script.headline} — ${gen.input.topic}`.slice(0, 500),
      tags: ["post", gen.input.platform, gen.id],
    });
    const output: CompositionOutput = {
      assetId: asset.id,
      width: result.width,
      height: result.height,
      contrast: result.contrast,
      textColor: result.textColor,
      backgroundColor: result.backgroundColor,
      fontsUsed: result.fontsUsed,
    };
    return { output, provider: "sitare-composer", model: `next/og:${storyboard.scenes[0].template}` };
  }

  async function finish(report: QualityReport) {
    const composition = stages.composition?.output as CompositionOutput;
    const selection = out("asset_selection", (v) => assetSelectionSchema.parse(v));
    const used = [...selection.scenes.map((s) => (s.source === "asset" ? s.assetId : null)), selection.logoAssetId].filter((id): id is string => !!id);
    if (used.length) await repo.markAssetsUsed(workspaceId, used).catch(() => undefined);
    return (
      (await save({
        status: "completed",
        currentStage: null,
        outputAssetId: composition.assetId,
        completedAt: new Date().toISOString(),
        error: report.passed ? null : `Delivered after ${MAX_QC_RETRIES} retries with open quality issues: ${report.feedback}`,
      })) ?? gen
    );
  }
}

function totalCost(stages: ContentGeneration["stages"]) {
  return Math.round(Object.values(stages).reduce((sum, s) => sum + (s?.costUsd ?? 0), 0) * 1e6) / 1e6;
}

/** Convenience accessor for the UI/API: the script of a generation, if it ran. */
export function generationScript(gen: ContentGeneration): PostScript | null {
  const r = postScriptSchema.safeParse(gen.stages.script?.output);
  return r.success ? r.data : null;
}
