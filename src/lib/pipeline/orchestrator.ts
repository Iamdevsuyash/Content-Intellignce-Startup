/**
 * Generation orchestrator — runs the pipeline stages for one `ContentGeneration`, persisting every
 * stage record as it goes so the UI can poll progress and any stage can be restarted later.
 *
 *   script → storyboard → asset_selection → image_generation → composition → quality_check
 *
 * Both formats run the same stages. Script, storyboard and composition have a video variant
 * (`format: "video"`: several scenes, a closing card and a rendered MP4); the others work per scene.
 *
 * Quality-check failures go back to the stage that owns them, with the reviewer's instructions as
 * feedback, at most `MAX_QC_ROUNDS` times; after that the post is delivered with its report so the
 * business can decide. Copy-only rewrites keep the layout and image (no new image is paid for).
 *
 * Runs in-process (`after()` in the route handlers). Nothing here depends on that: a job queue can
 * call `runGeneration` instead without changing the API or UI. Saving progress retries network
 * failures, so a dropped connection near the end does not lose a finished post.
 *
 * With `GENERATION_HANDOFF=1` a video does not have to fit in one run: before a stage that needs more
 * time than is left, the run saves its progress and returns a `queued` job with a `currentStage`, and
 * whoever polls it next takes it over (`claimGenerationHandoff`) and runs the following stretch.
 * The pictures and the narration are produced in parallel, the narration waiting in storage for composition.
 */
import "server-only";
import type { AIRequestOverrides } from "@/lib/ai/config";
import { loadWorkspaceContext } from "@/lib/ai/context";
import { languageName } from "@/lib/workspace/language";
import { deleteAssetAndFile } from "@/lib/assets/service";
import { getRepository } from "@/lib/data";
import { retryOnNetworkError } from "@/lib/errors";
import { GENERATION_STAGES, type ContentGeneration, type GenerationFormat, type GenerationStage, type StageRecord } from "@/lib/types";
import type { ZodType } from "zod";
import {
  assetSelectionSchema,
  compositionSchema,
  imageGenerationSchema,
  qualityReportSchema,
  scriptSchemaFor,
  storyboardSchema,
  videoScriptSchema,
  type PostScript,
  type Storyboard,
  type VideoScript,
} from "./schemas";
import { runAssetSelectionStage } from "./stages/asset-selection";
import { runCompositionStage } from "./stages/composition";
import { runImageGenerationStage } from "./stages/image-generation";
import { runQualityCheckStage } from "./stages/quality-check";
import { runScriptStage } from "./stages/script";
import { applyScriptToStoryboard, runStoryboardStage } from "./stages/storyboard";
import { prewarmNarration, runVideoCompositionStage } from "./stages/video-composition";
import { MAX_JOB_AGE_MS, generationBudgetMs, handoffEnabled, hasTimeForRetry, renderDeadline, shouldHandOff, shouldNarrate } from "./video-limits";
import { runVideoScriptStage } from "./stages/video-script";
import { applyScriptToVideoStoryboard, runVideoStoryboardStage, syncVoiceover } from "./stages/video-storyboard";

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

  // One run has to fit the host's function limit (Vercel: 300 s); see `video-limits.ts`.
  const deadline = Date.now() + generationBudgetMs();
  const stages: Stages = structuredClone(gen.stages);
  const feedback = { ...opts.feedback };
  const video = gen.format === "video";
  // Pause between stages instead of running into the host's time limit (see `shouldHandOff`).
  const handoff = video && handoffEnabled();
  let ranStage = false;
  const scriptSchema = scriptSchemaFor(gen.format);
  const persist = (patch: Parameters<typeof repo.updateGeneration>[2] = {}) =>
    retryOnNetworkError(() => repo.updateGeneration(workspaceId, generationId, { stages: structuredClone(stages), costUsd: totalCost(stages), ...patch }));

  let i = GENERATION_STAGES.findIndex((s) => !isDone(stages[s]));
  if (i < 0) i = GENERATION_STAGES.length;
  // A run that paused before this stage left the feedback and retry count it had (`handoff`).
  const resumed = stages[GENERATION_STAGES[i]]?.handoff;
  let qcRounds = resumed?.qcRounds ?? 0;
  if (resumed?.feedback) feedback[GENERATION_STAGES[i]] ??= resumed.feedback;
  let current: GenerationStage | null = null;

  try {
    await persist({ status: "running", error: null });
    const loaded = await loadWorkspaceContext(workspaceId);
    // A post written in another language than the business default: every stage sees that language.
    const ctx = gen.input.language ? { ...loaded, workspace: { ...loaded.workspace, brand: { ...loaded.workspace.brand, language: languageName(gen.input.language) } } } : loaded;
    const assets = await repo.listAssets(workspaceId);
    const excluded = new Set(gen.input.excludeAssetIds ?? []);

    while (i < GENERATION_STAGES.length) {
      const stage = GENERATION_STAGES[i];
      const prev = stages[stage];
      if (handoff && ranStage && shouldHandOff(stage, deadline)) {
        // A queued job with a current stage is picked up by the next poll (`claimGenerationHandoff`).
        current = null;
        logTimings(generationId, stages, `paused before ${stage}`);
        stages[stage] = { ...(prev ?? { costUsd: 0, latencyMs: 0, attempts: 0 }), status: "pending", handoff: { feedback: feedback[stage], qcRounds } };
        return await persist({ status: "queued", currentStage: stage });
      }
      current = stage;
      stages[stage] = { status: "running", costUsd: prev?.costUsd ?? 0, latencyMs: 0, attempts: (prev?.attempts ?? 0) + 1, startedAt: new Date().toISOString() };
      await persist({ currentStage: stage });

      const started = Date.now();
      const stageOpts = { overrides: opts.overrides, feedback: feedback[stage] };
      let result: StageResult;

      switch (stage) {
        case "script": {
          const r = await scriptStage(gen.format)(ctx, gen.input, stageOpts);
          result = { output: r.data, ...aiMeta(r.meta) };
          break;
        }
        case "storyboard": {
          const r = video
            ? await runVideoStoryboardStage({ workspace: ctx.workspace, input: gen.input, script: outputOf(stages, "script", videoScriptSchema), assets }, stageOpts)
            : await runStoryboardStage({ workspace: ctx.workspace, input: gen.input, script: outputOf(stages, "script", scriptSchema), assets }, stageOpts);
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
          const storyboard = outputOf(stages, "storyboard", storyboardSchema);
          // The narration needs only the script, so it is spoken while the pictures are drawn.
          const [out] = await Promise.all([
            runImageGenerationStage({
              workspace: ctx.workspace,
              input: gen.input,
              generationId,
              overrides: opts.overrides,
              storyboard,
              selection: outputOf(stages, "asset_selection", assetSelectionSchema),
            }),
            video
              ? prewarmNarration({ workspace: ctx.workspace, generationId, script: outputOf(stages, "script", scriptSchema), storyboard, tone: gen.input.tone ?? ctx.workspace.brand.tone, narrate: await shouldNarrate(gen) })
              : undefined,
          ]);
          const generated = out.scenes.filter((s) => s.source === "generated");
          // Report the real provider when only some scenes fell back to the placeholder.
          const shown = generated.find((s) => !s.mock) ?? generated[0];
          result = {
            output: out,
            status: generated.length ? "completed" : "skipped",
            provider: shown?.provider ?? undefined,
            model: shown?.model ?? undefined,
            costUsd: generated.reduce((s, g) => s + g.costUsd, 0),
          };
          break;
        }
        case "composition": {
          await discardOutput(workspaceId, prev); // a re-composed post replaces the superseded one
          const args = {
            workspace: ctx.workspace,
            generationId,
            script: outputOf(stages, "script", scriptSchema),
            storyboard: outputOf(stages, "storyboard", storyboardSchema),
            selection: outputOf(stages, "asset_selection", assetSelectionSchema),
            images: outputOf(stages, "image_generation", imageGenerationSchema),
          };
          if (video) {
            const r = await runVideoCompositionStage({
              ...args,
              tone: gen.input.tone ?? ctx.workspace.brand.tone,
              topic: gen.input.topic,
              overrides: opts.overrides,
              narrate: await shouldNarrate(gen),
              deadline: renderDeadline(deadline),
            });
            result = { output: r.output, provider: r.renderer, model: "satori overlays", costUsd: r.costUsd };
          } else {
            const r = await runCompositionStage({ ...args, topic: gen.input.topic, overrides: opts.overrides });
            result = { output: r.output, provider: "next/og", model: "satori", costUsd: r.costUsd };
          }
          break;
        }
        case "quality_check": {
          const r = await runQualityCheckStage(
            {
              workspace: ctx.workspace,
              input: gen.input,
              script: outputOf(stages, "script", scriptSchema),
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
      ranStage = true;

      if (stage === "quality_check") {
        const report = qualityReportSchema.parse(result.output);
        // With handoff the retry gets a fresh run, so only the job's total age limits it.
        const retryFits = handoff ? Date.now() - new Date(gen.createdAt).getTime() < MAX_JOB_AGE_MS : hasTimeForRetry(deadline, gen.format);
        if (!report.passed && report.retryStage && qcRounds < MAX_QC_ROUNDS && !retryFits) {
          console.warn(`[sitare/pipeline] generation ${generationId}: quality retry skipped, not enough time left; delivered with its report`);
        }
        if (!report.passed && report.retryStage && qcRounds < MAX_QC_ROUNDS && retryFits) {
          qcRounds++;
          feedback[report.retryStage] = report.feedback;
          if (report.retryStage === "script" && hasVisuals(stages)) {
            // Copy-only fix: rewrite the words, re-typeset the same layout and image.
            resetFrom(stages, "composition");
            current = "script";
            await rewriteCopy(stages, gen.format, (fb) => scriptStage(gen.format)(ctx, gen.input, { overrides: opts.overrides, feedback: fb }), feedback.script, persist);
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
    logTimings(generationId, stages, "done");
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

/** One log line with where the time went, so a slow video can be diagnosed from the host's logs. */
function logTimings(generationId: string, stages: Stages, note: string) {
  const parts = GENERATION_STAGES.flatMap((s) => (stages[s]?.latencyMs ? [`${s} ${(stages[s]!.latencyMs / 1000).toFixed(1)}s`] : []));
  console.info(`[sitare/pipeline] generation ${generationId} ${note}: ${parts.join(", ") || "no stage finished"}`);
}

function hasVisuals(stages: Stages) {
  return Boolean(stages.storyboard?.output) && isDone(stages.asset_selection) && isDone(stages.image_generation);
}

/** Script stage for a format. */
function scriptStage(format: GenerationFormat): (...args: Parameters<typeof runScriptStage>) => Promise<{ data: PostScript; meta: Parameters<typeof aiMeta>[0] }> {
  return format === "video" ? runVideoScriptStage : runScriptStage;
}

/** Put new words into an existing storyboard, keeping its layout and pictures (no LLM call). */
export function applyScript(storyboard: Storyboard, script: PostScript): Storyboard {
  return storyboard.format === "video" ? applyScriptToVideoStoryboard(storyboard, videoScriptSchema.parse(script)) : applyScriptToStoryboard(storyboard, script);
}

/** Re-run the script stage, then put the new words into the existing storyboard (no LLM call). */
async function rewriteCopy(
  stages: Stages,
  format: GenerationFormat,
  rerun: (feedback: string | undefined) => ReturnType<ReturnType<typeof scriptStage>>,
  feedback: string | undefined,
  persist: () => Promise<unknown>,
) {
  const prev = stages.script;
  const storyboard = storyboardSchema.parse(stages.storyboard!.output);
  // A video keeps its scenes and pictures, so the rewrite must keep one line per scene.
  const beats = format === "video" ? storyboard.scenes.length - 1 : 0;
  stages.script = { status: "running", costUsd: prev?.costUsd ?? 0, latencyMs: 0, attempts: (prev?.attempts ?? 0) + 1, startedAt: new Date().toISOString() };
  await persist();
  const started = Date.now();
  const r = await rerun(beats ? [feedback, keepScenesInstruction(storyboard)].filter(Boolean).join(" ") : feedback);
  const script = beats ? keepBeats(videoScriptSchema.parse(r.data), videoScriptSchema.safeParse(prev?.output).data, beats) : r.data;
  stages.script = finish(stages.script, { output: script, ...aiMeta(r.meta) }, Date.now() - started);
  stages.storyboard = { ...stages.storyboard!, output: applyScript(storyboard, script) };
}

/**
 * What a video's copy-only rewrite must keep: the pictures stay, so each line has to stay on the
 * scene drawn for it (a rewrite that reorders the lines puts them over the wrong pictures).
 */
export function keepScenesInstruction(storyboard: Storyboard): string {
  const [hook, ...rest] = storyboard.scenes;
  const pictures = [`hook: ${hook.visual.description}`, ...rest.map((s, i) => `beat ${i + 1}: ${s.visual.description}`)];
  return `Keep exactly ${rest.length} beats, in the same order, each about what its scene's picture shows (the pictures stay) — ${pictures.join(" | ")}`;
}

/** Exactly `count` beats: extra lines are dropped, missing ones keep the previous script's line. */
function keepBeats(script: VideoScript, previous: VideoScript | undefined, count: number): VideoScript {
  const beats = script.beats.slice(0, count);
  for (let i = beats.length; i < count; i++) beats.push(previous?.beats[i] ?? beats[i - 1]);
  return { ...script, beats };
}

/* ---------------------------------- regeneration ---------------------------------- */

export interface RegenerateRequest {
  /** Stage to restart from; earlier completed stages are copied from the source version. */
  fromStage: GenerationStage;
  /** Instructions for `fromStage` from the business ("warmer tone", "show the clinic"). */
  feedback?: string;
  /** Edited copy: re-typesets the existing layout and image (restarts from composition). */
  edits?: Partial<Pick<VideoScript, "headline" | "supportingLine" | "cta" | "caption" | "hashtags" | "beats">>;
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
    const parsed = scriptSchemaFor(source.format).safeParse({ ...(script as PostScript), ...req.edits });
    if (!parsed.success) throw new RegenerateError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    const board = storyboardSchema.parse(storyboard);
    if (board.format === "video" && (parsed.data as VideoScript).beats.length !== board.scenes.length - 1) {
      throw new RegenerateError(`Keep one line per scene (${board.scenes.length - 1}); to change the number of scenes, write the video again.`);
    }
    if (board.format === "video") parsed.data = syncVoiceover(videoScriptSchema.parse(script), parsed.data as VideoScript);
    fromStage = "composition";
    copyBefore(source.stages, stages, fromStage);
    stages.script = { ...stages.script!, output: parsed.data, provider: "user", model: "edited", costUsd: 0, latencyMs: 0, attempts: 1 };
    stages.storyboard = { ...stages.storyboard!, output: applyScript(board, parsed.data) };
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
