import { z } from "zod";
import { ApiError, fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { suggestMemes } from "@/lib/editor/memes/service";
import { MEME_ITEM_MAX } from "@/lib/editor/memes/recommend";
import { editContextSchema } from "@/lib/editor/types";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";
/** Reading four meme feeds, spaced out, can take several seconds the first time (then it is cached). */
export const maxDuration = 30;

const querySchema = z.object({
  description: editContextSchema.shape.description,
  /** Comma-separated, like the upload form. */
  tags: z.string().max(400).default(""),
  item: z.string().trim().max(MEME_ITEM_MAX).default(""),
});

/** Meme formats that suit this business, ranked, with captions ready to use. Read-only. See docs/plans/VIDEO_EDITOR.md. */
export async function GET(req: Request) {
  try {
    if (!FEATURES.videoEditor) throw new ApiError("The video editor is not enabled.", 404);
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const params = Object.fromEntries(new URL(req.url).searchParams);
    const parsed = querySchema.safeParse(params);
    if (!parsed.success) throw new ApiError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    const workspace = await (await getRepository()).getWorkspace(workspaceId);
    if (!workspace) throw new ApiError("This workspace could not be found.", 404);
    const tags = parsed.data.tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 20);
    return ok(await suggestMemes(workspace, { description: parsed.data.description, tags, item: parsed.data.item }));
  } catch (err) {
    return fail(err);
  }
}
