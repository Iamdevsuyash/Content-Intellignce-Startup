import { after } from "next/server";
import { overridesFromHeaders } from "@/lib/ai/config";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { createGenerationJob, failIfStale, runGeneration } from "@/lib/pipeline";
import { generationInputSchema } from "@/lib/pipeline/input";

export const dynamic = "force-dynamic";
/** Generation runs after the response; give it room on hosts that honour this. */
export const maxDuration = 300;

export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const repo = await getRepository();
    const limit = Math.min(50, Number(new URL(req.url).searchParams.get("limit")) || 20);
    const list = await repo.listGenerations(workspaceId, { limit });
    return ok(await Promise.all(list.map(failIfStale)));
  } catch (err) {
    return fail(err);
  }
}

/** Creates a generation job and runs it in the background. Poll GET /api/generations/[id]. */
export async function POST(req: Request) {
  try {
    const { workspaceId, userId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const input = await parseBody(req, generationInputSchema);
    const repo = await getRepository();
    if (input.assetIds?.length) {
      const found = await Promise.all(input.assetIds.map((id) => repo.getAsset(workspaceId, id)));
      if (found.some((a) => !a)) throw new ApiError("One of the selected assets does not exist", 422);
    }
    const job = await createGenerationJob(workspaceId, userId, input);
    const overrides = overridesFromHeaders(req.headers);
    after(() => runGeneration(workspaceId, job.id, { overrides }).catch((e) => console.error("[sitare/pipeline]", e)));
    return ok(job, undefined, { status: 202 });
  } catch (err) {
    return fail(err);
  }
}
