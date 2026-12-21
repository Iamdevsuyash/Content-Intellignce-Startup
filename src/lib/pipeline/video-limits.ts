/**
 * Free-tier guard rails for short videos, and the time budget of one generation run.
 *
 * A video uses ~6 scene pictures (Cloudflare's free allowance is ~60 images a day) and ~5 TTS calls
 * (Gemini's free allowance is ~2 narrated videos a day). Without a limit one busy afternoon uses
 * the day's quota up and image posts start failing too. Everything here is off unless an env var
 * sets it, so Docker/VM installs and paid keys are unaffected.
 *
 * - `VIDEO_DAILY_LIMIT`: videos started per UTC day, all workspaces together.
 * - `VIDEO_DAILY_LIMIT_PER_WORKSPACE`: the same for one workspace.
 * - `VIDEO_VOICEOVER_DAILY_LIMIT`: only the first N videos of the UTC day are narrated; later ones
 *   are silent (subtitles stay). Failed and regenerated videos count, because they spent the quota.
 * - `GENERATION_BUDGET_MS`: one run's time budget (default 270 s, inside Vercel's 300 s). A quality
 *   retry that cannot finish in what is left is skipped and the video is delivered with its report.
 */
import { getRepository } from "@/lib/data";
import type { ContentGeneration, GenerationStage } from "@/lib/types";

export interface VideoLimits {
  dailyTotal: number | null;
  dailyPerWorkspace: number | null;
  voicedPerDay: number | null;
}

/** Raised when today's video allowance is used up; the route turns it into a 429. */
export class VideoLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VideoLimitError";
  }
}

export function videoLimitsFromEnv(env: Record<string, string | undefined> = process.env): VideoLimits {
  return {
    dailyTotal: readLimit(env.VIDEO_DAILY_LIMIT),
    dailyPerWorkspace: readLimit(env.VIDEO_DAILY_LIMIT_PER_WORKSPACE),
    voicedPerDay: readLimit(env.VIDEO_VOICEOVER_DAILY_LIMIT),
  };
}

/** A whole number of 0 or more; unset, empty, "off" or anything else means no limit. */
function readLimit(value: string | undefined): number | null {
  const text = value?.trim();
  if (!text || !/^\d+$/.test(text)) return null;
  return Number(text);
}

/** Midnight UTC of the day containing `at`: when Cloudflare's free allowance resets. */
export function utcDayStart(at: Date): Date {
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
}

/** Throws `VideoLimitError` when a new video would go over today's allowance. */
export async function assertVideoAllowed(workspaceId: string, now = new Date(), limits = videoLimitsFromEnv()): Promise<void> {
  if (limits.dailyTotal === null && limits.dailyPerWorkspace === null) return;
  const repo = await getRepository();
  const since = utcDayStart(now);
  if (limits.dailyPerWorkspace !== null && (await repo.countGenerations({ format: "video", workspaceId, since })) >= limits.dailyPerWorkspace) {
    throw new VideoLimitError(`This workspace has used its ${limits.dailyPerWorkspace} free videos for today. They renew tomorrow; image posts still work.`);
  }
  if (limits.dailyTotal !== null && (await repo.countGenerations({ format: "video", since })) >= limits.dailyTotal) {
    throw new VideoLimitError("Today's free videos are used up. They renew tomorrow; image posts still work.");
  }
}

/**
 * Whether this video gets a voiceover: it is one of the first `voicedPerDay` videos started that
 * UTC day (counted from its own creation time, so a resumed job keeps its place).
 */
export async function shouldNarrate(gen: Pick<ContentGeneration, "createdAt">, limits = videoLimitsFromEnv()): Promise<boolean> {
  if (limits.voicedPerDay === null) return true;
  const created = new Date(gen.createdAt);
  const repo = await getRepository();
  const before = await repo.countGenerations({ format: "video", since: utcDayStart(created), before: created });
  return before < limits.voicedPerDay;
}

/* ---------------------------------- time budget ---------------------------------- */

export const DEFAULT_GENERATION_BUDGET_MS = 270_000;
/** Kept free at the end of a run for the quality check and saving the result. */
export const RENDER_RESERVE_MS = 30_000;
/** What a quality-check retry needs at least: new pictures (video only) plus composition and a second check. */
const RETRY_NEEDS_MS = { video: 120_000, image_post: 60_000 } as const;

export function generationBudgetMs(env: Record<string, string | undefined> = process.env): number {
  const value = Number(env.GENERATION_BUDGET_MS);
  return Number.isFinite(value) && value >= 30_000 ? value : DEFAULT_GENERATION_BUDGET_MS;
}

/**
 * Stage-by-stage handoff (`GENERATION_HANDOFF=1`): on a host that kills a request after a fixed time
 * (Vercel: 300 s) a video cannot run start to finish in one go. When the time left in this run is less
 * than what the next stage needs, the run saves its progress and pauses; the next poll of the job
 * continues it with a fresh budget. Off unless set, so Docker and VM installs run a job in one piece.
 */
export function handoffEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return /^(1|true|on)$/i.test(env.GENERATION_HANDOFF?.trim() ?? "");
}

/**
 * What each stage of a video needs at most (typical: a few seconds, pictures ~70 s, composition ~60 s):
 * pause before a stage when less than this is left. A run always does at least one stage, so every
 * continuation makes progress.
 */
const STAGE_NEEDS_MS: Record<GenerationStage, number> = {
  script: 45_000,
  storyboard: 45_000,
  asset_selection: 15_000,
  image_generation: 120_000,
  composition: 120_000,
  quality_check: 60_000,
};

/** True when the run should pause before `stage` and let a fresh invocation do it. */
export function shouldHandOff(stage: GenerationStage, deadline: number, now = Date.now()): boolean {
  return deadline - now < STAGE_NEEDS_MS[stage];
}

/** A quality retry is dropped once the job has been going this long overall, whatever the slices. */
export const MAX_JOB_AGE_MS = 12 * 60_000;

/** True when a retry from the failed check still fits before `deadline`. */
export function hasTimeForRetry(deadline: number, format: ContentGeneration["format"], now = Date.now()): boolean {
  return deadline - now >= RETRY_NEEDS_MS[format];
}

/** When rendering must be done: the run's deadline minus the time the quality check needs. */
export function renderDeadline(deadline: number): number {
  return deadline - RENDER_RESERVE_MS;
}
