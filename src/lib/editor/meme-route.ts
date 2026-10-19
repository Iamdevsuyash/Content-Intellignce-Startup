/**
 * `POST /api/editor/meme`: `preview` draws a meme card as the post will and `frame` as the video will (both
 * read-only, so they work in demo mode), `caption` writes its caption and `post` draws it and saves it as an image asset (both need write
 * access). The logic lives here, with the flag and the access check passed in, so tests can exercise it without a
 * browser session; the route file only wires them. It builds its own JSON responses (same `{ data }` and `{ error }` shapes as `@/lib/api`) so it does
 * not pull the session code in. Server-only.
 */
import "server-only";
import sharp from "sharp";
import type { resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { memeBodySchema } from "./meme-templates";
import { writeMemeCaption } from "./meme-caption";
import { MemeError, drawMemeFrame, drawMemePost, saveMemePost } from "./meme-service";

export interface MemeRouteDeps {
  /** The `videoEditor` flag. */
  enabled: boolean;
  resolve: typeof resolveWorkspaceFromRequest;
}

const json = (body: unknown, status: number) => Response.json(body, { status });
/** Width of the small copy the card-style picker shows. */
const THUMB_WIDTH = 270;

/** Errors from the resolver (`ApiError`) and the service carry the HTTP status they deserve. */
function failure(err: unknown): Response {
  const status = (err as { status?: unknown } | null)?.status;
  if (err instanceof Error && typeof status === "number") return json({ error: err.message }, status);
  console.error("[sitare/api]", err);
  return json({ error: err instanceof Error ? err.message : "Unexpected error" }, 500);
}

export async function handleMemeRequest(req: Request, deps: MemeRouteDeps): Promise<Response> {
  try {
    if (!deps.enabled) throw new MemeError("The video editor is not enabled.", 404);
    const parsed = memeBodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new MemeError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), 400);
    const { action, ...input } = parsed.data;
    // The caption spends the workspace's AI quota, so like the post it needs write access; the two drawings do not.
    const { workspaceId } = await deps.resolve(req, { requireWrite: action !== "preview" && action !== "frame" });
    const workspace = await (await getRepository()).getWorkspace(workspaceId);
    if (!workspace) throw new MemeError("This workspace could not be found.", 404);

    if (action === "preview" || action === "frame") {
      const image = action === "preview" ? (await drawMemePost(workspace, input))?.image : await drawMemeFrame(workspace, input);
      if (!image) throw new MemeError("Fill in the blanks to see this card.");
      const thumb = parsed.data.action === "preview" && parsed.data.thumb;
      const bytes = thumb ? await sharp(image.bytes).resize({ width: THUMB_WIDTH }).toBuffer() : Buffer.from(image.bytes);
      return new Response(new Uint8Array(bytes), { headers: { "content-type": image.mimeType, "cache-control": "no-store" } });
    }
    if (action === "caption") {
      const written = await writeMemeCaption(workspaceId, input);
      if (!written) throw new MemeError("Fill in the blanks to write a caption.");
      return json({ data: written }, 200);
    }
    const saved = await saveMemePost(workspace, input);
    if (!saved) throw new MemeError("Fill in the blanks to make this post.");
    return json({ data: saved }, 201);
  } catch (err) {
    return failure(err);
  }
}
