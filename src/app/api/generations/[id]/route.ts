import { after } from "next/server";
import { resolveAIOverrides } from "@/lib/ai/workspace-secrets";
import { ApiError, fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { failIfStale, runGeneration } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
/** A paused video carries on here (see below), so this request's `after()` work needs the full budget. */
export const maxDuration = 300;

/**
 * Job status, stage records and (when completed) `outputAssetId`. Polled by the generator UI.
 *
 * A video that paused between stages to stay inside the host's time limit (`GENERATION_HANDOFF`) is
 * continued by the poll that finds it: one caller wins `claimGenerationHandoff` and runs the next
 * stretch after the response, the others just see the job as running.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId, role, isDemo } = await resolveWorkspaceFromRequest(req);
    const { id } = await params;
    const repo = await getRepository();
    const generation = await repo.getGeneration(workspaceId, id);
    if (!generation) throw new ApiError("Generation not found", 404);
    const current = await failIfStale(generation);
    const headers = { "Cache-Control": "no-store" };

    if (current.status === "queued" && current.currentStage && (role !== "VIEWER" || isDemo) && (await repo.claimGenerationHandoff(workspaceId, id))) {
      const overrides = await resolveAIOverrides(req.headers, workspaceId, repo);
      after(() => runGeneration(workspaceId, id, { overrides }));
      return ok({ ...current, status: "running" as const }, undefined, { headers });
    }
    return ok(current, undefined, { headers });
  } catch (err) {
    return fail(err);
  }
}
