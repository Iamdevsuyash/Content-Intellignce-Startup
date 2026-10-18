import { z } from "zod";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { logTrendFeedback } from "@/lib/trend-intel/feedback";
import { FEEDBACK_EVENTS } from "@/lib/trend-intel/learning-store";
import type { TrendScanContent } from "@/lib/trend-intel/types";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";

const schema = z.object({
  scanId: z.string().min(1),
  events: z
    .array(
      z.object({
        trendId: z.string().min(1).max(120).optional(),
        generationId: z.string().min(1).max(120).optional(),
        event: z.enum(FEEDBACK_EVENTS),
        position: z.number().int().min(0).max(500).optional(),
      }),
    )
    .min(1)
    .max(100),
});

/**
 * Records what the user did with trends: shown (with list position), dismissed, accepted. The
 * server-side events (generated) are logged by /api/trends/generate. approved / published are
 * recorded by the screens that do the approving, with the generation id.
 */
export async function POST(req: Request) {
  try {
    if (!FEATURES.trends) throw new ApiError("Not found", 404);
    const { workspaceId, userId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const { scanId, events } = await parseBody(req, schema);
    const scan = await (await getRepository()).getLatestTrendScan(workspaceId);
    if (!scan || scan.id !== scanId || scan.status !== "ready") throw new ApiError("That trend scan is no longer current.", 409);
    const result = await logTrendFeedback({ workspaceId, userId, scanId, content: scan.content as TrendScanContent, items: events });
    return ok(result);
  } catch (err) {
    return fail(err);
  }
}
