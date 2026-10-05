import { after } from "next/server";
import { overridesFromHeaders } from "@/lib/ai/config";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { createRegeneration, runGeneration } from "@/lib/pipeline";
import { regenerateSchema } from "@/lib/pipeline/input";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Creates a new version that re-runs `fromStage` onwards, reusing earlier stage outputs. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId, userId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const { id } = await params;
    const body = await parseBody(req, regenerateSchema);
    const repo = await getRepository();
    const parent = await repo.getGeneration(workspaceId, id);
    if (!parent) throw new ApiError("Generation not found", 404);
    if (parent.status === "running" || parent.status === "queued") throw new ApiError("Wait for this version to finish first", 409);

    const patch = { ...(body.notes !== undefined ? { notes: body.notes } : {}), ...(body.assetIds ? { assetIds: body.assetIds } : {}) };
    const child = await createRegeneration(workspaceId, userId, id, body.fromStage, patch);
    const overrides = overridesFromHeaders(req.headers);
    after(() => runGeneration(workspaceId, child.id, { overrides, feedback: body.feedback }).catch((e) => console.error("[sitare/pipeline]", e)));
    return ok(child, undefined, { status: 202 });
  } catch (err) {
    return fail(err);
  }
}
