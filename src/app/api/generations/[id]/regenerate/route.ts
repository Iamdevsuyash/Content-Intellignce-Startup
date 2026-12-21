import { after } from "next/server";
import { z } from "zod";
import { resolveAIOverrides } from "@/lib/ai/workspace-secrets";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import {
  MAX_ACTIVE_PER_WORKSPACE,
  RegenerateError,
  VideoLimitError,
  assertVideoAllowed,
  countActiveGenerations,
  createRegeneration,
  runGeneration,
} from "@/lib/pipeline";
import { GENERATION_STAGES, type ContentGeneration } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const regenerateSchema = z.object({
  fromStage: z.enum(GENERATION_STAGES).default("script"),
  feedback: z.string().trim().max(500).optional(),
  differentPhoto: z.boolean().optional(),
  edits: z
    .object({
      headline: z.string(),
      supportingLine: z.string(),
      cta: z.string(),
      caption: z.string(),
      hashtags: z.array(z.string()),
      /** Video scene lines; the number of lines must stay the same. */
      beats: z.array(z.string()),
    })
    .partial()
    .optional(),
});

/**
 * Create the next version of a post or video, restarting from a stage (`fromStage`), with optional
 * feedback for that stage, or with edited text (`edits`, re-typesets the same layout and image).
 * Returns 202 with the new version; the source version is never changed.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId, userId } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    const { id } = await params;
    const body = await parseBody(req, regenerateSchema);
    // Before the new version exists: an unreadable workspace key fails the request instead of a queued job.
    const overrides = await resolveAIOverrides(req.headers, workspaceId);
    if ((await countActiveGenerations(workspaceId)) >= MAX_ACTIVE_PER_WORKSPACE) {
      throw new ApiError(`At most ${MAX_ACTIVE_PER_WORKSPACE} posts can be generated at once; wait for one to finish.`, 429);
    }

    // A new version of a video spends the same pictures and voice as a new video.
    if ((await (await getRepository()).getGeneration(workspaceId, id))?.format === "video") {
      await assertVideoAllowed(workspaceId).catch((err) => {
        throw err instanceof VideoLimitError ? new ApiError(err.message, 429) : err;
      });
    }

    let generation;
    try {
      generation = await createRegeneration(workspaceId, id, { ...body, edits: body.edits && Object.keys(body.edits).length ? body.edits : undefined, createdById: userId });
    } catch (err) {
      if (err instanceof RegenerateError) throw new ApiError(err.message, err.message === "Generation not found" ? 404 : 409);
      throw err;
    }

    // Feedback goes to the stage the new version actually restarts from.
    const feedback = body.feedback ? { [firstPending(generation.stages)]: body.feedback } : {};
    after(() => runGeneration(workspaceId, generation.id, { overrides, feedback }));
    return ok(generation, undefined, { status: 202 });
  } catch (err) {
    return fail(err);
  }
}

function firstPending(stages: ContentGeneration["stages"]) {
  return GENERATION_STAGES.find((s) => stages[s]?.status !== "completed" && stages[s]?.status !== "skipped") ?? "script";
}
