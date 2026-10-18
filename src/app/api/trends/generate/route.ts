import { after } from "next/server";
import { z } from "zod";
import { resolveAIOverrides } from "@/lib/ai/workspace-secrets";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { MAX_ACTIVE_PER_WORKSPACE, countActiveGenerations, runGeneration } from "@/lib/pipeline";
import { matchToGenerationInput, type TrendScanContent } from "@/lib/trend-intel";
import { recordTrendGeneration } from "@/lib/trend-intel/feedback";
import { PLATFORMS } from "@/lib/types";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const schema = z.object({
  scanId: z.string().min(1),
  trendId: z.string().min(1),
  platform: z.enum(PLATFORMS).optional(),
  notes: z.string().trim().max(500).optional(),
});

/**
 * Turns a matched trend from a stored scan into a branded post: the server rebuilds the trend
 * context from the scan (the browser never supplies it), then runs the content pipeline.
 * Poll GET /api/generations/[id] like any other generation.
 */
export async function POST(req: Request) {
  try {
    if (!FEATURES.trends) throw new ApiError("Not found", 404);
    const { workspaceId, userId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const { scanId, trendId, platform, notes } = await parseBody(req, schema);
    const repo = await getRepository();
    const scan = await repo.getLatestTrendScan(workspaceId);
    if (!scan || scan.id !== scanId || scan.status !== "ready") throw new ApiError("That trend scan is no longer current. Refresh trends and try again.", 409);
    const match = (scan.content as TrendScanContent).matches.find((m) => m.trendId === trendId);
    if (!match) throw new ApiError("Trend not found in this scan", 404);

    // Before the job exists: an unreadable workspace key fails the request instead of a queued job.
    const overrides = await resolveAIOverrides(req.headers, workspaceId, repo);
    if ((await countActiveGenerations(workspaceId)) >= MAX_ACTIVE_PER_WORKSPACE) {
      throw new ApiError(`At most ${MAX_ACTIVE_PER_WORKSPACE} posts can be generated at once; wait for one to finish.`, 429);
    }
    const job = await repo.createGeneration(workspaceId, { format: "image_post", input: matchToGenerationInput(match, { platform, notes }), createdById: userId });
    // Learning loop: log "generated" and link the post to its trend (best effort).
    const content = scan.content as TrendScanContent;
    await recordTrendGeneration({ workspaceId, userId, scanId, trend: content.trends.find((t) => t.id === trendId), trendId, title: match.title, generationId: job.id });
    after(() => runGeneration(workspaceId, job.id, { overrides }).catch((e) => console.error("[sitare/pipeline]", e)));
    return ok(job, undefined, { status: 202 });
  } catch (err) {
    return fail(err);
  }
}
