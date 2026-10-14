import { z } from "zod";
import { clearWorkspaceAISecret, describeWorkspaceAISecrets, saveWorkspaceAISecret } from "@/lib/ai/workspace-secrets";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";

const saveSchema = z.object({
  provider: z.enum(["anthropic", "openai", "gemini"]),
  /** Write-only: stored encrypted, never returned. A comma-separated list is kept as a rotation pool. */
  apiKey: z.string().min(1).max(4000),
});

/** Which providers have a workspace key (provider and last 4 characters only), and whether the caller can change them. */
export async function GET(req: Request) {
  try {
    const { workspaceId, role } = await resolveWorkspaceFromRequest(req);
    return ok(await describeWorkspaceAISecrets(await getRepository(), workspaceId, role));
  } catch (err) {
    return fail(err);
  }
}

/** Owners only: store (or replace) the workspace's key for a provider, encrypted. Returns metadata, never the key. */
export async function PUT(req: Request) {
  try {
    const { workspaceId, role, userId } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    const { provider, apiKey } = await parseBody(req, saveSchema);
    const saved = await saveWorkspaceAISecret(await getRepository(), { workspaceId, role, userId }, provider, apiKey);
    return ok({ provider: saved.provider, last4: saved.last4, updatedAt: saved.updatedAt });
  } catch (err) {
    return fail(err);
  }
}

/** Owners only: remove the workspace's key for `?provider=`. */
export async function DELETE(req: Request) {
  try {
    const { workspaceId, role, userId } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    const provider = new URL(req.url).searchParams.get("provider");
    if (!provider) throw new ApiError("provider is required");
    await clearWorkspaceAISecret(await getRepository(), { workspaceId, role, userId }, provider);
    return ok({ cleared: true });
  } catch (err) {
    return fail(err);
  }
}
