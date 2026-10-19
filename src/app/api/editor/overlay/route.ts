import { ApiError, fail, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { drawOverlay } from "@/lib/editor/overlay-service";
import { overlaySchema } from "@/lib/editor/types";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";

const bodySchema = overlaySchema.pick({ kind: true, templateId: true, fields: true, text: true });

/** Draws one hook, meme or follow-up card exactly as the export will, so the editor can preview it. Read-only. */
export async function POST(req: Request) {
  try {
    if (!FEATURES.videoEditor) throw new ApiError("The video editor is not enabled.", 404);
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    const workspace = await (await getRepository()).getWorkspace(workspaceId);
    if (!workspace) throw new ApiError("This workspace could not be found.", 404);
    const image = await drawOverlay(workspace, parsed.data);
    if (!image) throw new ApiError("Fill in the blanks to see this card.", 422);
    return new Response(Buffer.from(image.bytes), { headers: { "content-type": image.mimeType, "cache-control": "no-store" } });
  } catch (err) {
    return fail(err);
  }
}
