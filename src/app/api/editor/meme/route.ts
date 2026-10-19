import { resolveWorkspaceFromRequest } from "@/lib/api";
import { handleMemeRequest } from "@/lib/editor/meme-route";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";

/** Draws a meme card (`preview`) or makes it an image post (`post`); see docs/plans/VIDEO_EDITOR.md. */
export async function POST(req: Request) {
  return handleMemeRequest(req, { enabled: FEATURES.videoEditor, resolve: resolveWorkspaceFromRequest });
}
