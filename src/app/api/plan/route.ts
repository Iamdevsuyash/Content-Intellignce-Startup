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
 * Changes the plan. Billing is not integrated yet, so this is the owner's (or a demo visitor's)
 * switch; when payments arrive, this is called from the payment webhook instead.
 */
export async function PUT(req: Request) {
  try {
    if (!FEATURES.plans) throw new ApiError("Not found", 404);
    const { workspaceId, role } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    if (role !== "OWNER" && role !== "VIEWER") throw new ApiError("Only the workspace owner can change the plan", 403);
    const { plan } = await parseBody(req, z.object({ plan: z.enum(PLAN_IDS) }));
    const ws = await (await getRepository()).updateWorkspace(workspaceId, { plan });
    return ok({ plan: normalizePlan(ws.plan) });
  } catch (err) {
    return fail(err);
  }
}
