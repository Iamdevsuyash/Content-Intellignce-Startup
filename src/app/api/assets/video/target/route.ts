import { ApiError, fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { createVideoUploadTarget } from "@/lib/assets/service";
import { UploadError } from "@/lib/assets/upload";
import { videoTargetSchema } from "@/lib/assets/video-upload";

export const dynamic = "force-dynamic";

/**
 * Step 1 of a video upload: `{ contentType, bytes }` → where to send the file. Videos are too big
 * for a request to this app, so the browser uploads straight to storage (Supabase signed upload, or
 * the local-development route), then calls `/api/assets/video/complete`.
 */
export async function POST(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    const parsed = videoTargetSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(parsed.error.issues.map((i) => i.message).join("; "));
    return ok(await createVideoUploadTarget(workspaceId, parsed.data.contentType, parsed.data.bytes));
  } catch (err) {
    return fail(err instanceof UploadError ? new ApiError(err.message, 422) : err);
  }
}
