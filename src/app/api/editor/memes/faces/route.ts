import { resolveWorkspaceFromRequest } from "@/lib/api";
import { handleFaceSave, handleFacesList } from "@/lib/editor/memes/face-route";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";
/** One image search the first time a format is asked for (then it is cached), plus a download when a picture is saved. */
export const maxDuration = 30;

/** A meme format's famous pictures (read-only); see docs/plans/VIDEO_EDITOR.md. */
export async function GET(req: Request) {
  return handleFacesList(req, { enabled: FEATURES.videoEditor, resolve: resolveWorkspaceFromRequest });
}

/** Saves the famous picture the owner picked to their Brand Assets, with its credit line. */
export async function POST(req: Request) {
  return handleFaceSave(req, { enabled: FEATURES.videoEditor, resolve: resolveWorkspaceFromRequest });
}
