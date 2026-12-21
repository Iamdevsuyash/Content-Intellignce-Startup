import { fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { describeSpeechConfig } from "@/lib/ai/speech";
import { videoLimitsFromEnv } from "@/lib/pipeline";
import { describeVideoRenderer, inspectFfmpeg } from "@/lib/video";
import { remoteRenderConfig } from "@/lib/video/remote";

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
        renderWorkerConfigured: Boolean(remoteRenderConfig()),
        handoff: process.env.GENERATION_HANDOFF === "1",
        ffmpeg: await inspectFfmpeg(),
        // Why a video can be silent: no TTS key, or the day's narrations (VIDEO_VOICEOVER_DAILY_LIMIT) used up.
        speech: describeSpeechConfig(),
        limits: videoLimitsFromEnv(),
      },
      undefined,
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return fail(err);
  }
}
