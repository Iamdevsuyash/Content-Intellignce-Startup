import { fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { describeVideoRenderer, inspectFfmpeg } from "@/lib/video";

export const dynamic = "force-dynamic";

/**
 * Why videos are, or are not, offered on this server: the renderer chosen and what the ffmpeg lookup
 * found. For whoever runs the deployment (open it in the browser while signed in); holds no secrets,
 * only whether things are set.
 */
export async function GET(req: Request) {
  try {
    await resolveWorkspaceFromRequest(req);
    return ok(
      {
        ...(await describeVideoRenderer()),
        renderer_env: process.env.VIDEO_RENDERER?.trim() || null,
        shotstackKeySet: Boolean(process.env.SHOTSTACK_API_KEY?.trim()),
        handoff: process.env.GENERATION_HANDOFF === "1",
        ffmpeg: await inspectFfmpeg(),
      },
      undefined,
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return fail(err);
  }
}
