import { NextResponse } from "next/server";
import { ApiError, resolveWorkspaceFromRequest } from "@/lib/api";
import { FEATURES } from "@/lib/features";
import { resolvePublishConfig } from "@/lib/publish";
import { availableOAuthPlatforms, checkState, completeConnection, isOAuthPlatform } from "@/lib/publish/oauth";

export const dynamic = "force-dynamic";

/**
 * Where the platform sends the owner back after consent. The browser is navigating, so the answer
 * is a redirect to Settings with the outcome in the query, never JSON. The signed `state` must
 * match the signed-in user and workspace and be fresh; anything else is refused before the code is used.
 */
export async function GET(req: Request, ctx: { params: Promise<{ platform: string }> }) {
  const url = new URL(req.url);
  const baseUrl = process.env.APP_BASE_URL?.trim() || url.origin;
  const back = (outcome: "connected" | "error", detail?: string) => {
    const target = new URL("/settings", baseUrl);
    target.searchParams.set("social", outcome);
    if (detail) target.searchParams.set("reason", detail.slice(0, 200));
    return NextResponse.redirect(target);
  };

  try {
    if (!FEATURES.publishing) throw new ApiError("Not found", 404);
    const { platform } = await ctx.params;
    if (!isOAuthPlatform(platform)) throw new ApiError("Not found", 404);
    const denied = url.searchParams.get("error");
    if (denied) return back("error", url.searchParams.get("error_description") ?? "The connection was cancelled.");

    const { workspaceId, userId, role } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    if (role !== "OWNER") throw new ApiError("Only the account owner can connect publishing.", 403);
    if (!checkState(url.searchParams.get("state"), workspaceId, userId, platform)) throw new ApiError("The connection request expired or did not come from this session. Try again.", 400);
    const code = url.searchParams.get("code");
    if (!code) throw new ApiError("The platform did not send an authorization code.", 400);
    const cfg = resolvePublishConfig();
    if (!cfg || !availableOAuthPlatforms(cfg).includes(platform)) throw new ApiError(`Connecting ${platform} is not set up on this server.`, 503);

    await completeConnection(workspaceId, platform, cfg, baseUrl, code);
    return back("connected");
  } catch (err) {
    if (!(err instanceof ApiError)) console.error("[sitare/social-oauth]", err);
    return back("error", err instanceof Error ? err.message : "Could not connect the account.");
  }
}
