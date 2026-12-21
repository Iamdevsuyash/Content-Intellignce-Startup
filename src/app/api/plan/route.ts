import { z } from "zod";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { normalizePlan, PLAN_IDS, PLANS, segmentOf } from "@/lib/plans";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    if (!FEATURES.plans) throw new ApiError("Not found", 404);
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const ws = await (await getRepository()).getWorkspace(workspaceId);
    if (!ws) throw new ApiError("Workspace not found", 404);
    return ok({ plan: normalizePlan(ws.plan), segment: segmentOf(ws.industry), plans: PLANS });
  } catch (err) {
    return fail(err);
  }
}

/**
 * Changes the plan directly. Without billing (flag `billing` off) this is the owner's (or a demo
 * visitor's) free switch. With billing on, a real workspace's plan changes only when a billing admin
 * approves its payment (src/lib/billing), so this switch is left to the demo workspace alone.
 */
export async function PUT(req: Request) {
  try {
    if (!FEATURES.plans) throw new ApiError("Not found", 404);
    const { workspaceId, role, isDemo } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    if (!isDemo && FEATURES.billing) throw new ApiError("Plans change when your payment is confirmed. Pay for the plan on this page.", 403);
    if (!isDemo && role !== "OWNER") throw new ApiError("Only the workspace owner can change the plan", 403);
    const { plan } = await parseBody(req, z.object({ plan: z.enum(PLAN_IDS) }));
    const ws = await (await getRepository()).updateWorkspace(workspaceId, { plan });
    return ok({ plan: normalizePlan(ws.plan) });
  } catch (err) {
    return fail(err);
  }
}
