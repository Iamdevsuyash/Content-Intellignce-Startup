import { after } from "next/server";
import { z } from "zod";
import { overridesFromHeaders } from "@/lib/ai/config";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { createGenerationJob, runGeneration } from "@/lib/pipeline";
import { matchToGenerationInput, type TrendScanContent } from "@/lib/trend-intel";
import { recordTrendGeneration } from "@/lib/trend-intel/feedback";
import { PLATFORMS } from "@/lib/types";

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
    const { workspaceId, userId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const { scanId, trendId, platform, notes } = await parseBody(req, schema);
    const repo = await getRepository();
    const scan = await repo.getLatestTrendScan(workspaceId);
    if (!scan || scan.id !== scanId || scan.status !== "ready") throw new ApiError("That trend scan is no longer current. Refresh trends and try again.", 409);
    const match = (scan.content as TrendScanContent).matches.find((m) => m.trendId === trendId);
    if (!match) throw new ApiError("Trend not found in this scan", 404);

    const job = await createGenerationJob(workspaceId, userId, matchToGenerationInput(match, { platform, notes }));
    // Learning loop: log "generated" and link the post to its trend (best effort).
    const content = scan.content as TrendScanContent;
    await recordTrendGeneration({ workspaceId, userId, scanId, trend: content.trends.find((t) => t.id === trendId), trendId, title: match.title, generationId: job.id });
    const overrides = overridesFromHeaders(req.headers);
    after(() => runGeneration(workspaceId, job.id, { overrides }).catch((e) => console.error("[sitare/pipeline]", e)));
    return ok(job, undefined, { status: 202 });
  } catch (err) {
    return fail(err);
  }
}
