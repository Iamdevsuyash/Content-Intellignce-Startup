import { NextResponse } from "next/server";
import { ApiError, fail, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { getStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

const SIGNED_URL_TTL_SECONDS = 300;

/**
 * Serves an asset's file after checking workspace access. Supabase-backed files redirect to a
 * short-lived signed URL; local files are streamed. Paths are immutable, so responses cache privately.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const { id } = await params;
    const repo = await getRepository();
    const asset = await repo.getAsset(workspaceId, id);
    if (!asset) throw new ApiError("Asset not found", 404);

    const storage = await getStorage();
    const signed = await storage.signedUrl(asset.storagePath, SIGNED_URL_TTL_SECONDS);
    if (signed) {
      return NextResponse.redirect(signed, { status: 302, headers: { "Cache-Control": `private, max-age=${SIGNED_URL_TTL_SECONDS - 60}` } });
    }

    const data = await storage.get(asset.storagePath);
    if (!data) throw new ApiError("Asset file missing", 404);
    return new NextResponse(new Blob([data as Uint8Array<ArrayBuffer>], { type: asset.mimeType }), {
      headers: {
        "Content-Type": asset.mimeType,
        "Content-Length": String(data.byteLength),
        "Cache-Control": "private, max-age=86400, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch (err) {
    return fail(err);
  }
}
