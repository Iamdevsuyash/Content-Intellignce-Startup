import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { deleteAssetAndFile } from "@/lib/assets/service";
import { assetUpdateSchema } from "@/lib/assets/upload";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";

interface Params {
  params: Promise<{ id: string }>;
}

export async function GET(req: Request, { params }: Params) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const { id } = await params;
    const repo = await getRepository();
    const asset = await repo.getAsset(workspaceId, id);
    if (!asset) throw new ApiError("Asset not found", 404);
    return ok(asset);
  } catch (err) {
    return fail(err);
  }
}

/** Edit metadata: `type`, `description`, `tags[]`. Generated assets and videos keep their type. */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const { id } = await params;
    const update = await parseBody(req, assetUpdateSchema);
    const repo = await getRepository();
    const existing = await repo.getAsset(workspaceId, id);
    if (!existing) throw new ApiError("Asset not found", 404);
    if ((existing.type === "generated" || existing.type === "video") && update.type) throw new ApiError(`${existing.type === "video" ? "Videos" : "Generated assets"} cannot change type`);
    return ok(await repo.updateAsset(workspaceId, id, update));
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(req: Request, { params }: Params) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const { id } = await params;
    if (!(await deleteAssetAndFile(workspaceId, id))) throw new ApiError("Asset not found", 404);
    return ok({ id });
  } catch (err) {
    return fail(err);
  }
}
