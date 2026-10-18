import { ApiError, fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { failIfStale } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

/** Job status, stage records and (when completed) `outputAssetId`. Polled by the generator UI. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const { id } = await params;
    const repo = await getRepository();
    const generation = await repo.getGeneration(workspaceId, id);
    if (!generation) throw new ApiError("Generation not found", 404);
    return ok(await failIfStale(generation), undefined, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return fail(err);
  }
}
