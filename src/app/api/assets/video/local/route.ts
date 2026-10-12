import { ApiError, fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { MAX_VIDEO_UPLOAD_BYTES, isVideoMime } from "@/lib/assets/video-upload";
import { getStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Local development only (`STORAGE_DRIVER=local`): `PUT ?path=<workspace>/uploads/<uuid>.mp4` with the
 * raw bytes. With Supabase the browser uploads to the bucket directly and this route does not exist.
 * It is excluded from the middleware so its body is not subject to the middleware's size limit.
 */
export async function PUT(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    const storage = await getStorage();
    if (storage.kind !== "local") throw new ApiError("Not found", 404);
    const path = new URL(req.url).searchParams.get("path") ?? "";
    const contentType = req.headers.get("content-type") ?? "";
    const target = await storage.createUploadTarget(path).catch(() => null);
    if (!target || !path.startsWith(`${workspaceId}/uploads/`)) throw new ApiError("That upload does not belong to this workspace.", 403);
    if (!isVideoMime(contentType)) throw new ApiError("Only MP4, MOV and WebM videos are supported.", 422);
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.length === 0) throw new ApiError("The file is empty.", 422);
    if (bytes.length > MAX_VIDEO_UPLOAD_BYTES) throw new ApiError(`Videos must be ${MAX_VIDEO_UPLOAD_BYTES / 1024 / 1024} MB or smaller.`, 413);
    await storage.put(path, bytes, contentType);
    return ok({ path, bytes: bytes.length });
  } catch (err) {
    return fail(err);
  }
}
