/**
 * Generation orchestrator — runs the pipeline stages for one `ContentGeneration`, persisting every
 * stage record as it goes so the UI can poll progress and any stage can be restarted later.
 *
 *   script → storyboard → asset_selection → image_generation → composition → quality_check
 *
 * Quality-check failures go back to the stage that owns them, with the reviewer's instructions as
 * feedback, at most `MAX_QC_ROUNDS` times; after that the post is delivered with its report so the
 * business can decide. Copy-only rewrites keep the layout and image (no new image is paid for).
 *
 * Runs in-process (`after()` in the route handlers). Nothing here depends on that: a job queue can
 * call `runGeneration` instead without changing the API or UI.
 */
import "server-only";
import type { AIRequestOverrides } from "@/lib/ai/config";
import { loadWorkspaceContext } from "@/lib/ai/context";
import { deleteAssetAndFile } from "@/lib/assets/service";
import { getRepository } from "@/lib/data";
import { GENERATION_STAGES, type ContentGeneration, type GenerationStage, type StageRecord } from "@/lib/types";
import type { ZodType } from "zod";
import {
  assetSelectionSchema,
  compositionSchema,
  imageGenerationSchema,
  postScriptSchema,
  qualityReportSchema,
  storyboardSchema,
  type PostScript,
} from "./schemas";
import { runAssetSelectionStage } from "./stages/asset-selection";
import { runCompositionStage } from "./stages/composition";
import { runImageGenerationStage } from "./stages/image-generation";
import { runQualityCheckStage } from "./stages/quality-check";
import { runScriptStage } from "./stages/script";
import { applyScriptToStoryboard, runStoryboardStage } from "./stages/storyboard";

/** Times quality check may send work back before the post is delivered with its report. */
export const MAX_QC_ROUNDS = 2;
/** A queued/running job not updated for this long is treated as dead (server restart, crash). */
export const STALE_AFTER_MS = 10 * 60_000;
/** Concurrent jobs per workspace; protects the shared free image quota. */
export const MAX_ACTIVE_PER_WORKSPACE = 3;

export interface RunGenerationOptions {
  /** Per-request AI settings from the browser. Held in memory only, never persisted. */
  overrides?: AIRequestOverrides;
  /** Instructions for a stage (from the business on regeneration). */
  feedback?: Partial<Record<GenerationStage, string>>;
}

type Stages = ContentGeneration["stages"];

interface StageResult {
  output: unknown;
  status?: "completed" | "skipped";
  provider?: string;
  model?: string;
  costUsd?: number;
}

/** Run (or resume) a generation from its first unfinished stage. Never throws; failures are persisted. */
export async function runGeneration(workspaceId: string, generationId: string, opts: RunGenerationOptions = {}): Promise<ContentGeneration | null> {
  const repo = await getRepository();
  const gen = await repo.getGeneration(workspaceId, generationId);
  if (!gen) return null;

  const stages: Stages = structuredClone(gen.stages);
  const feedback = { ...opts.feedback };
  const persist = (patch: Parameters<typeof repo.updateGeneration>[2] = {}) =>
    repo.updateGeneration(workspaceId, generationId, { stages: structuredClone(stages), costUsd: totalCost(stages), ...patch });

  let i = GENERATION_STAGES.findIndex((s) => !isDone(stages[s]));
  if (i < 0) i = GENERATION_STAGES.length;
  let qcRounds = 0;
  let current: GenerationStage | null = null;

  try {
    await persist({ status: "running", error: null });
    const ctx = await loadWorkspaceContext(workspaceId);
    const assets = await repo.listAssets(workspaceId);
    const excluded = new Set(gen.input.excludeAssetIds ?? []);

    while (i < GENERATION_STAGES.length) {
      const stage = GENERATION_STAGES[i];
      current = stage;
      const prev = stages[stage];
      stages[stage] = { status: "running", costUsd: prev?.costUsd ?? 0, latencyMs: 0, attempts: (prev?.attempts ?? 0) + 1, startedAt: new Date().toISOString() };
      await persist({ currentStage: stage });

      const started = Date.now();
      const stageOpts = { overrides: opts.overrides, feedback: feedback[stage] };
      let result: StageResult;

      switch (stage) {
        case "script": {
          const r = await runScriptStage(ctx, gen.input, stageOpts);
          result = { output: r.data, ...aiMeta(r.meta) };
          break;
        }
        case "storyboard": {
          const script = outputOf(stages, "script", postScriptSchema);
          const r = await runStoryboardStage({ workspace: ctx.workspace, input: gen.input, script, assets }, stageOpts);
          result = { output: r.data, ...aiMeta(r.meta) };
          break;
        }
        case "asset_selection": {
          const r = await runAssetSelectionStage(
            { workspace: ctx.workspace, input: gen.input, storyboard: outputOf(stages, "storyboard", storyboardSchema), assets: assets.filter((a) => !excluded.has(a.id)) },
            stageOpts,
          );
          result = { output: r.data, ...(r.meta ? aiMeta(r.meta) : { provider: "rules", model: "sitare-rules", costUsd: 0 }) };
          break;
        }
        case "image_generation": {
          const out = await runImageGenerationStage({
            workspace: ctx.workspace,
            input: gen.input,
            generationId,
            overrides: opts.overrides,
            storyboard: outputOf(stages, "storyboard", storyboardSchema),
            selection: outputOf(stages, "asset_selection", assetSelectionSchema),
          });
          const generated = out.scenes.filter((s) => s.source === "generated");
          result = {
            output: out,
            status: generated.length ? "completed" : "skipped",
            provider: generated[0]?.provider ?? undefined,
            model: generated[0]?.model ?? undefined,
            costUsd: generated.reduce((s, g) => s + g.costUsd, 0),
          };
          break;
        }
        case "composition": {
          await discardOutput(workspaceId, prev); // a re-composed post replaces the superseded one
          const out = await runCompositionStage({
            workspace: ctx.workspace,
            generationId,
            script: outputOf(stages, "script", postScriptSchema),
            storyboard: outputOf(stages, "storyboard", storyboardSchema),
            selection: outputOf(stages, "asset_selection", assetSelectionSchema),
            images: outputOf(stages, "image_generation", imageGenerationSchema),
          });
          result = { output: out, provider: "next/og", model: "satori", costUsd: 0 };
          break;
        }
        case "quality_check": {
          const r = await runQualityCheckStage(
            {
              workspace: ctx.workspace,
              input: gen.input,
              script: outputOf(stages, "script", postScriptSchema),
              storyboard: outputOf(stages, "storyboard", storyboardSchema),
              selection: outputOf(stages, "asset_selection", assetSelectionSchema),
              images: outputOf(stages, "image_generation", imageGenerationSchema),
              composition: outputOf(stages, "composition", compositionSchema),
            },
            stageOpts,
          );
          result = { output: r.data, ...aiMeta(r.meta) };
          break;
        }
      }

      stages[stage] = finish(stages[stage]!, result, Date.now() - started);

      if (stage === "quality_check") {
        const report = qualityReportSchema.parse(result.output);
        if (!report.passed && report.retryStage && qcRounds < MAX_QC_ROUNDS) {
          qcRounds++;
          feedback[report.retryStage] = report.feedback;
          if (report.retryStage === "script" && hasVisuals(stages)) {
            // Copy-only fix: rewrite the words, re-typeset the same layout and image.
            resetFrom(stages, "composition");
            current = "script";
            await rewriteCopy(stages, () => runScriptStage(ctx, gen.input, { overrides: opts.overrides, feedback: feedback.script }), persist);
            i = GENERATION_STAGES.indexOf("composition");
          } else {
            resetFrom(stages, report.retryStage);
            i = GENERATION_STAGES.indexOf(report.retryStage);
          }
          await persist();
          continue;
        }
      }
      i++;
    }

    current = null;
    const composition = outputOf(stages, "composition", compositionSchema);
    const selection = outputOf(stages, "asset_selection", assetSelectionSchema);
    const used = selection.scenes.map((s) => s.assetId).filter((id): id is string => Boolean(id));
    if (used.length) await repo.markAssetsUsed(workspaceId, used);

    return await persist({ status: "completed", currentStage: null, outputAssetId: composition.assetId, completedAt: new Date().toISOString(), error: null });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[sitare/pipeline] generation ${generationId} failed at ${current ?? "setup"}:`, err);
    if (current && stages[current]) stages[current] = { ...stages[current]!, status: "failed", error: message, completedAt: new Date().toISOString() };
    return persist({ status: "failed", currentStage: current, error: message }).catch(() => null);
  }
}

function hasVisuals(stages: Stages) {
  return Boolean(stages.storyboard?.output) && isDone(stages.asset_selection) && isDone(stages.image_generation);
}

/** Re-run the script stage, then put the new words into the existing storyboard (no LLM call). */
async function rewriteCopy(stages: Stages, rerun: () => ReturnType<typeof runScriptStage>, persist: () => Promise<unknown>) {
  const prev = stages.script;
  stages.script = { status: "running", costUsd: prev?.costUsd ?? 0, latencyMs: 0, attempts: (prev?.attempts ?? 0) + 1, startedAt: new Date().toISOString() };
  await persist();
  const started = Date.now();
  const r = await rerun();
  stages.script = finish(stages.script, { output: r.data, ...aiMeta(r.meta) }, Date.now() - started);
  const storyboard = storyboardSchema.parse(stages.storyboard!.output);
  stages.storyboard = { ...stages.storyboard!, output: applyScriptToStoryboard(storyboard, r.data) };
}

/* ---------------------------------- regeneration ---------------------------------- */

export interface RegenerateRequest {
  /** Stage to restart from; earlier completed stages are copied from the source version. */
  fromStage: GenerationStage;
  /** Instructions for `fromStage` from the business ("warmer tone", "show the clinic"). */
  feedback?: string;
  /** Edited copy: re-typesets the existing layout and image (restarts from composition). */
  edits?: Partial<Pick<PostScript, "headline" | "supportingLine" | "cta" | "caption" | "hashtags">>;
  /** Exclude the photo the source version used (for "use a different photo"). */
  differentPhoto?: boolean;
  createdById?: string | null;
}

export class RegenerateError extends Error {}

/**
 * Create the next version of a generation. Nothing is overwritten: the new version copies the
 * source's finished stages up to `fromStage` and runs the rest (call `runGeneration` next).
 */
export async function createRegeneration(workspaceId: string, sourceId: string, req: RegenerateRequest): Promise<ContentGeneration> {
  const repo = await getRepository();
  const source = await repo.getGeneration(workspaceId, sourceId);
  if (!source) throw new RegenerateError("Generation not found");
  if (source.status === "queued" || source.status === "running") throw new RegenerateError("This version is still being generated.");

  let fromStage = req.fromStage;
  const stages: Stages = {};
  let input = source.input;

  if (req.edits) {
    const script = source.stages.script?.output;
    const storyboard = source.stages.storyboard?.output;
    if (!script || !storyboard || !isDone(source.stages.image_generation)) throw new RegenerateError("Text can only be edited once the post has been composed.");
    const parsed = postScriptSchema.safeParse({ ...(script as PostScript), ...req.edits });
    if (!parsed.success) throw new RegenerateError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    fromStage = "composition";
    copyBefore(source.stages, stages, fromStage);
    stages.script = { ...stages.script!, output: parsed.data, provider: "user", model: "edited", costUsd: 0, latencyMs: 0, attempts: 1 };
    stages.storyboard = { ...stages.storyboard!, output: applyScriptToStoryboard(storyboardSchema.parse(storyboard), parsed.data) };
  } else {
    // Restarting after a stage that never finished is a restart from that stage.
    const firstUnfinished = GENERATION_STAGES.find((s) => !isDone(source.stages[s]));
    if (firstUnfinished && GENERATION_STAGES.indexOf(firstUnfinished) < GENERATION_STAGES.indexOf(fromStage)) fromStage = firstUnfinished;
    copyBefore(source.stages, stages, fromStage);
  }

  if (req.differentPhoto) {
    const sel = assetSelectionSchema.safeParse(source.stages.asset_selection?.output);
    const used = sel.success ? sel.data.scenes.map((s) => s.assetId).filter((id): id is string => Boolean(id)) : [];
    input = {
      ...input,
      excludeAssetIds: [...new Set([...(input.excludeAssetIds ?? []), ...used])],
      assetIds: (input.assetIds ?? []).filter((id) => !used.includes(id)),
    };
  }

  return repo.createGeneration(workspaceId, {
    format: source.format,
    input,
    parentId: source.id,
    version: source.version + 1,
    stages,
    createdById: req.createdById ?? null,
  });
}

/* ---------------------------------- job health ---------------------------------- */

/** Marks a queued/running job that stopped updating as failed, so the UI never polls forever. */
export async function failIfStale(gen: ContentGeneration, now = Date.now()): Promise<ContentGeneration> {
  if (gen.status !== "queued" && gen.status !== "running") return gen;
  if (now - new Date(gen.updatedAt).getTime() < STALE_AFTER_MS) return gen;
  const repo = await getRepository();
  const stages: Stages = structuredClone(gen.stages);
  const message = "Generation stopped responding (the server may have restarted). Regenerate to try again.";
  if (gen.currentStage && stages[gen.currentStage]) stages[gen.currentStage] = { ...stages[gen.currentStage]!, status: "failed", error: message };
  return (await repo.updateGeneration(gen.workspaceId, gen.id, { status: "failed", error: message, stages })) ?? gen;
}

export async function countActiveGenerations(workspaceId: string): Promise<number> {
  const repo = await getRepository();
  const recent = await repo.listGenerations(workspaceId, { limit: 20 });
  const live = await Promise.all(recent.map((g) => failIfStale(g)));
  return live.filter((g) => g.status === "queued" || g.status === "running").length;
}

/* ---------------------------------- helpers ---------------------------------- */

function isDone(r: StageRecord | undefined) {
  return r?.status === "completed" || r?.status === "skipped";
}

function outputOf<T>(stages: Stages, stage: GenerationStage, schema: ZodType<T>): T {
  const parsed = schema.safeParse(stages[stage]?.output);
  if (!parsed.success) throw new Error(`The ${stage.replace("_", " ")} stage has no valid output; regenerate from that stage.`);
  return parsed.data;
}

function aiMeta(meta: { provider: string; model: string; costUsd?: number }) {
  return { provider: meta.provider, model: meta.model, costUsd: meta.costUsd ?? 0 };
}

/** Close a running record: cost accumulates across attempts, latency is this attempt's. */
function finish(rec: StageRecord, result: StageResult, latencyMs: number): StageRecord {
  return {
    ...rec,
    status: result.status ?? "completed",
    output: result.output,
    provider: result.provider,
    model: result.model,
    costUsd: rec.costUsd + (result.costUsd ?? 0),
    latencyMs,
    error: undefined,
    completedAt: new Date().toISOString(),
  };
}

/** Mark `from` and every later stage pending again, keeping attempts and spent cost. */
function resetFrom(stages: Stages, from: GenerationStage) {
  for (const s of GENERATION_STAGES.slice(GENERATION_STAGES.indexOf(from))) {
    const r = stages[s];
    if (r) stages[s] = { ...r, status: "pending" };
  }
}

function copyBefore(from: Stages, to: Stages, stage: GenerationStage) {
  for (const s of GENERATION_STAGES.slice(0, GENERATION_STAGES.indexOf(stage))) {
    if (isDone(from[s])) to[s] = structuredClone(from[s]!);
  }
}

function totalCost(stages: Stages) {
  return Object.values(stages).reduce((sum, r) => sum + (r?.costUsd ?? 0), 0);
}

/** Delete the post a previous composition attempt of this same generation produced. */
async function discardOutput(workspaceId: string, prev: StageRecord | undefined) {
  const parsed = compositionSchema.safeParse(prev?.output);
  if (parsed.success) await deleteAssetAndFile(workspaceId, parsed.data.assetId).catch(() => undefined);
}
