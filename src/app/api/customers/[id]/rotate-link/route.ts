import { ApiError, fail, ok, resolveWorkspaceFromRequest, requireFeature } from "@/lib/api";
import { withPortal } from "@/lib/customers/http";
import { newAccessToken } from "@/lib/customers/service";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Issues a new portal link; the old one stops working (e.g. sent to the wrong number). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    await requireFeature(workspaceId, "customers");
    const { id } = await params;
    const repo = await getRepository();
    const updated = await repo.updateCustomer(workspaceId, id, { accessToken: newAccessToken() });
    if (!updated) throw new ApiError("Customer not found", 404);
    return ok(withPortal(req, updated));
  } catch (err) {
    return fail(err);
  }
}
