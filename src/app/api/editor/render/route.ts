import { ApiError, fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { editPlanSchema } from "@/lib/editor/types";
import { EditorRenderError, renderEditPlan } from "@/lib/editor/render";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";
/** A minute of footage renders in about a minute on one core; leave headroom. */
export const maxDuration = 300;

/** Renders the user's manual edit (see docs/plans/VIDEO_EDITOR.md) and returns the new video asset. */
export async function POST(req: Request) {
  try {
    if (!FEATURES.videoEditor) throw new ApiError("The video editor is not enabled.", 404);
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    const parsed = editPlanSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    const result = await renderEditPlan(workspaceId, parsed.data);
    return ok(result, undefined, { status: 201 });
  } catch (err) {
    return fail(err instanceof EditorRenderError ? new ApiError(err.message, err.status) : err);
  }
}
