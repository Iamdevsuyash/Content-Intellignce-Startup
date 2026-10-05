"use server";

import { revalidatePath } from "next/cache";
import { getRepository } from "@/lib/data";
import { resolveActiveWorkspace } from "@/lib/auth/session";
import { parseWorkspaceProfileForm, profileToWorkspaceUpdate } from "./profile";

export interface ProfileActionResult {
  success?: boolean;
  error?: string;
}

/** Saves the business & brand profile of the active workspace. Owners only (matches the RLS policy). */
export async function updateWorkspaceProfileAction(_prev: unknown, formData: FormData): Promise<ProfileActionResult> {
  const ctx = await resolveActiveWorkspace();
  if (ctx.mode !== "authenticated") return { error: "Sign in to edit your workspace." };
  if (ctx.role !== "OWNER") return { error: "Only workspace owners can edit the brand profile." };

  const parsed = parseWorkspaceProfileForm(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => i.message).join("; ") };
  }

  try {
    const repo = await getRepository();
    const { logoAssetId } = parsed.data;
    if (logoAssetId) {
      const logo = await repo.getAsset(ctx.workspace.id, logoAssetId);
      if (!logo || logo.type === "video") return { error: "The selected logo is not an image in this workspace." };
    }
    await repo.updateWorkspace(ctx.workspace.id, profileToWorkspaceUpdate(parsed.data));
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to save workspace" };
  }

  revalidatePath("/", "layout");
  return { success: true };
}
