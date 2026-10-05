import { ApiError, fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { failIfStale } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const { id } = await params;
    const repo = await getRepository();
    const gen = await repo.getGeneration(workspaceId, id);
    if (!gen) throw new ApiError("Generation not found", 404);
    return ok(await failIfStale(gen));
  } catch (err) {
    return fail(err);
  }
}
