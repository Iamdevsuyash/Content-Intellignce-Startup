import { z } from "zod";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { encryptSecret } from "@/lib/crypto/secret-box";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { describePublishConfig } from "@/lib/publish";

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
    return ok({ publishing: describePublishConfig(), connections: await repo.listSocialConnections(workspaceId) });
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
    if (publishing.provider) await (await getRepository()).deleteSocialConnection(workspaceId, publishing.provider);
    return ok({ disconnected: true });
  } catch (err) {
    return fail(err);
  }
}
