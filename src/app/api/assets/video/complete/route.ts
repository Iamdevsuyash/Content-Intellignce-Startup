import { ApiError, fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { completeVideoUpload } from "@/lib/assets/service";
import { UploadError } from "@/lib/assets/upload";
import { videoCompleteSchema } from "@/lib/assets/video-upload";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Step 2 of a video upload, after the browser has sent the file: checks it, reads its length and
 * size, saves a poster frame and creates the asset. `client` carries what the browser measured, used
 * when the server has no ffprobe.
 */
export async function POST(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    const parsed = videoCompleteSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    const asset = await completeVideoUpload(workspaceId, parsed.data);
    return ok(asset, undefined, { status: 201 });
  } catch (err) {
    return fail(err instanceof UploadError ? new ApiError(err.message, 422) : err);
  }
}
