import { ApiError, fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { FEATURES } from "@/lib/features";
import { resolvePublishConfig } from "@/lib/publish";
import { availableOAuthPlatforms, buildAuthorizeUrl, createState, isOAuthPlatform } from "@/lib/publish/oauth";

export const dynamic = "force-dynamic";

/** Owners only: the platform's consent-screen URL, to send the browser to. */
export async function GET(req: Request, ctx: { params: Promise<{ platform: string }> }) {
  try {
    if (!FEATURES.publishing) throw new ApiError("Not found", 404);
    const { platform } = await ctx.params;
    if (!isOAuthPlatform(platform)) throw new ApiError("Not found", 404);
    const { workspaceId, userId, role } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    if (role !== "OWNER") throw new ApiError("Only the account owner can connect publishing.", 403);
    const cfg = resolvePublishConfig();
    if (!cfg || !availableOAuthPlatforms(cfg).includes(platform)) throw new ApiError(`Connecting ${platform} is not set up on this server.`, 503);
    const baseUrl = process.env.APP_BASE_URL?.trim() || new URL(req.url).origin;
    let state: string;
    try {
      state = createState(workspaceId, userId, platform);
    } catch (err) {
      throw new ApiError(err instanceof Error ? err.message : "Could not start the connection.", 503);
    }
    return ok({ url: buildAuthorizeUrl(platform, cfg, baseUrl, state) });
  } catch (err) {
    return fail(err);
  }
}
