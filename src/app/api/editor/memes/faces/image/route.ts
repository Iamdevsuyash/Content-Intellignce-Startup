import { resolveWorkspaceFromRequest } from "@/lib/api";
import { handleFaceImage } from "@/lib/editor/memes/face-route";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";

/** A small copy of a famous meme picture for the suggestions, fetched by the server. */
export async function GET(req: Request) {
  return handleFaceImage(req, { enabled: FEATURES.videoEditor, resolve: resolveWorkspaceFromRequest });
}
