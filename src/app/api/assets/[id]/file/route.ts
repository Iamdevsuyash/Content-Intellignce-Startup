import { NextResponse } from "next/server";
import { ApiError, fail, resolveWorkspaceFromRequest } from "@/lib/api";
import { parseRange } from "@/lib/http-range";
import { getRepository } from "@/lib/data";
import { getStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

const SIGNED_URL_TTL_SECONDS = 300;

/**
 * Serves an asset's file after checking workspace access. Supabase-backed files redirect to a
 * short-lived signed URL; local files are streamed. Paths are immutable, so responses cache privately.
 * Byte ranges are honoured: browsers need them to seek in (and, in Safari, to play) generated videos.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const { id } = await params;
    const repo = await getRepository();
    const asset = await repo.getAsset(workspaceId, id);
    if (!asset) throw new ApiError("Asset not found", 404);

    // `?poster=1` serves a video's still frame instead of the video.
    const poster = new URL(req.url).searchParams.get("poster") === "1";
    const filePath = poster ? asset.posterPath : asset.storagePath;
    if (!filePath) throw new ApiError("Asset has no poster", 404);
    const mimeType = poster ? "image/jpeg" : asset.mimeType;

    const storage = await getStorage();
    const signed = await storage.signedUrl(filePath, SIGNED_URL_TTL_SECONDS);
    if (signed) {
      return NextResponse.redirect(signed, { status: 302, headers: { "Cache-Control": `private, max-age=${SIGNED_URL_TTL_SECONDS - 60}` } });
    }

    const data = await storage.get(filePath);
    if (!data) throw new ApiError("Asset file missing", 404);
    const headers = {
      "Content-Type": mimeType,
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Accept-Ranges": "bytes",
    };

    const range = parseRange(req.headers.get("range"), data.byteLength);
    if (range === "invalid") return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${data.byteLength}` } });
    if (range) {
      const part = data.subarray(range.start, range.end + 1);
      return new NextResponse(new Blob([part as Uint8Array<ArrayBuffer>], { type: mimeType }), {
        status: 206,
        headers: { ...headers, "Content-Length": String(part.byteLength), "Content-Range": `bytes ${range.start}-${range.end}/${data.byteLength}` },
      });
    }
    return new NextResponse(new Blob([data as Uint8Array<ArrayBuffer>], { type: mimeType }), {
      headers: { ...headers, "Content-Length": String(data.byteLength) },
    });
  } catch (err) {
    return fail(err);
  }
}
