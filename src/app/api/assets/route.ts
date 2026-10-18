import { z } from "zod";
import { ApiError, fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { uploadImageAsset } from "@/lib/assets/service";
import { assetMetadataSchema, MAX_UPLOAD_BYTES, UploadError } from "@/lib/assets/upload";
import { getRepository } from "@/lib/data";
import { ASSET_TYPES } from "@/lib/types";

export const dynamic = "force-dynamic";

const listQuery = z.object({ type: z.enum(ASSET_TYPES).optional() });

export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const parsed = listQuery.safeParse({ type: new URL(req.url).searchParams.get("type") ?? undefined });
    if (!parsed.success) throw new ApiError("Unknown asset type");
    const repo = await getRepository();
    return ok(await repo.listAssets(workspaceId, parsed.data));
  } catch (err) {
    return fail(err);
  }
}

/** Multipart upload: `file` (PNG/JPEG/WebP), `type`, optional `description` and comma-separated `tags`. */
export async function POST(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new ApiError("Expected a multipart/form-data body");
    }
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError("Missing file");
    if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(`Files must be ${MAX_UPLOAD_BYTES / 1024 / 1024} MB or smaller.`, 413);

    const text = (key: string) => (typeof form.get(key) === "string" ? (form.get(key) as string) : undefined);
    const metadata = assetMetadataSchema.safeParse({ type: text("type"), description: text("description"), tags: text("tags") });
    if (!metadata.success) throw new ApiError(metadata.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));

    const asset = await uploadImageAsset(workspaceId, new Uint8Array(await file.arrayBuffer()), metadata.data);
    return ok(asset, undefined, { status: 201 });
  } catch (err) {
    return fail(err instanceof UploadError ? new ApiError(err.message, 422) : err);
  }
}
