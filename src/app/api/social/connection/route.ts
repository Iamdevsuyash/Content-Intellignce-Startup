import { z } from "zod";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { encryptSecret } from "@/lib/crypto/secret-box";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { describePublishConfig, resolvePublishConfig } from "@/lib/publish";
import { availableOAuthPlatforms, connectedPlatforms, disconnectPlatform, isOAuthPlatform } from "@/lib/publish/oauth";
import { isDirectProvider } from "@/lib/publish/types";

export const dynamic = "force-dynamic";

const saveSchema = z.object({
  /** The workspace's Ayrshare Profile Key. */
  profileKey: z.string().trim().min(8).max(200),
  label: z.string().trim().max(80).default(""),
});

function requireFeature() {
  if (!FEATURES.publishing) throw new ApiError("Not found", 404);
}

/** Whether publishing is available and this workspace's connection (never its secret). */
export async function GET(req: Request) {
  try {
    requireFeature();
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const repo = await getRepository();
    const publishing = describePublishConfig();
    // Direct providers connect through OAuth: which accounts can be connected here, and which already are.
    const direct = publishing.provider !== null && isDirectProvider(publishing.provider);
    return ok({
      publishing,
      connections: await repo.listSocialConnections(workspaceId),
      oauth: { available: direct ? availableOAuthPlatforms(resolvePublishConfig()) : [], connected: direct ? await connectedPlatforms(workspaceId, publishing.provider!) : [] },
    });
  } catch (err) {
    return fail(err);
  }
}

/** Owners only: store the workspace's provider profile key, encrypted. */
export async function PUT(req: Request) {
  try {
    requireFeature();
    const { workspaceId, role } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    if (role !== "OWNER") throw new ApiError("Only the account owner can connect publishing.", 403);
    const { profileKey, label } = await parseBody(req, saveSchema);
    const publishing = describePublishConfig();
    if (!publishing.provider) throw new ApiError("Publishing is not set up on this server.", 503);
    if (isDirectProvider(publishing.provider)) throw new ApiError("Connect Instagram or YouTube with the Connect buttons; keys are not used for direct publishing.", 400);
    let secretEnc: string;
    try {
      secretEnc = encryptSecret(profileKey);
    } catch (err) {
      throw new ApiError(err instanceof Error ? err.message : "Could not store the key.", 503);
    }
    const repo = await getRepository();
    return ok(await repo.saveSocialConnection(workspaceId, { provider: publishing.provider, label, secretEnc }));
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(req: Request) {
  try {
    requireFeature();
    const { workspaceId, role } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    if (role !== "OWNER") throw new ApiError("Only the account owner can disconnect publishing.", 403);
    const publishing = describePublishConfig();
    if (publishing.provider) {
      // Direct providers can forget one platform (`?platform=instagram`) and keep the other.
      const platform = new URL(req.url).searchParams.get("platform");
      if (platform && isDirectProvider(publishing.provider)) {
        if (!isOAuthPlatform(platform)) throw new ApiError("Unknown platform", 400);
        await disconnectPlatform(workspaceId, publishing.provider, platform);
      } else {
        await (await getRepository()).deleteSocialConnection(workspaceId, publishing.provider);
      }
    }
    return ok({ disconnected: true });
  } catch (err) {
    return fail(err);
  }
}
