import { after } from "next/server";
import { z } from "zod";
import { describeVideoClipConfig } from "@/lib/ai/video";
import { resolveAIOverrides } from "@/lib/ai/workspace-secrets";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { MAX_ACTIVE_PER_WORKSPACE, VideoLimitError, assertVideoAllowed, countActiveGenerations, failIfStale, runGeneration } from "@/lib/pipeline";
import { loadTrendBrief } from "@/lib/trends/brief";
import { CONTENT_LANGUAGE_CODES, GENERATION_FORMATS, PLATFORMS, TONES, type ContentLanguage } from "@/lib/types";
import { describeVideoRenderer } from "@/lib/video";

export const dynamic = "force-dynamic";
/** Generation runs after the response (see `after()`); this bounds it on hosts that honour it. */
export const maxDuration = 300;

const createSchema = z.object({
  /** `image_post` (default) or `video` (15–30 s vertical). */
  format: z.enum(GENERATION_FORMATS).default("image_post"),
  topic: z.string().trim().min(3).max(300),
  platform: z.enum(PLATFORMS).default("instagram"),
  tone: z.enum(TONES).optional(),
  notes: z.string().trim().max(500).optional(),
  /** Write this post in a language other than the business default. */
  language: z.enum(CONTENT_LANGUAGE_CODES as [ContentLanguage, ...ContentLanguage[]]).optional(),
  assetIds: z.array(z.string().min(1)).max(5).optional(),
  /** The workspace's trend the post was started from (Content Ideas); its details are read from the database. */
  trendId: z.string().min(1).max(100).optional(),
  /** Videos only: bring the opening scene to life with an AI clip (paid; off unless the server has a clip provider). */
  heroClip: z.boolean().optional(),
});

/** Generation history for the workspace, newest first. */
export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const limit = Math.min(50, Math.max(1, Number(new URL(req.url).searchParams.get("limit")) || 20));
    const repo = await getRepository();
    const list = await repo.listGenerations(workspaceId, { limit });
    return ok(await Promise.all(list.map((g) => failIfStale(g))));
  } catch (err) {
    return fail(err);
  }
}

/** Start a branded image post or short video. Returns 202 with the queued job; poll `GET /api/generations/[id]`. */
export async function POST(req: Request) {
  try {
    const { workspaceId, userId } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    const { format, trendId, ...fields } = await parseBody(req, createSchema);
    const repo = await getRepository();
    // Before the job exists: an unreadable workspace key fails the request instead of a queued job.
    const overrides = await resolveAIOverrides(req.headers, workspaceId, repo);

    if (format === "video") {
      const renderer = await describeVideoRenderer();
      if (!renderer.available) throw new ApiError(`Videos can't be made on this server yet. ${renderer.reason}`, 503);
      await assertVideoAllowed(workspaceId).catch((err) => {
        throw err instanceof VideoLimitError ? new ApiError(err.message, 429) : err;
      });
    }
    if (fields.heroClip) {
      if (format !== "video") throw new ApiError("An AI clip is only for videos.");
      if (!describeVideoClipConfig().enabled) throw new ApiError("AI clips are not set up on this server.", 503);
    }
    if (fields.assetIds?.length) {
      const owned = await Promise.all(fields.assetIds.map((id) => repo.getAsset(workspaceId, id)));
      if (owned.some((a) => !a)) throw new ApiError("One of the chosen assets does not exist in this workspace.");
    }
    if ((await countActiveGenerations(workspaceId)) >= MAX_ACTIVE_PER_WORKSPACE) {
      throw new ApiError(`At most ${MAX_ACTIVE_PER_WORKSPACE} posts can be generated at once; wait for one to finish.`, 429);
    }
    // A trend that has expired or gone since the idea was opened just drops out; the topic still stands.
    const trend = trendId ? await loadTrendBrief(workspaceId, trendId) : null;
    const input = trend ? { ...fields, trend } : fields;

    const generation = await repo.createGeneration(workspaceId, { format, input, createdById: userId });
    after(() => runGeneration(workspaceId, generation.id, { overrides }));
    return ok(generation, undefined, { status: 202 });
  } catch (err) {
    return fail(err);
  }
}
