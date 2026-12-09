import { ApiError, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { billingEnabled, billingFail, loadBillingOverview } from "@/lib/billing/server";

export const dynamic = "force-dynamic";

/** The workspace's subscription, its payments, and what and where to pay. */
export async function GET(req: Request) {
  try {
    if (!billingEnabled()) throw new ApiError("Not found", 404);
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    return ok(await loadBillingOverview(workspaceId));
  } catch (err) {
    return billingFail(err);
  }
}
