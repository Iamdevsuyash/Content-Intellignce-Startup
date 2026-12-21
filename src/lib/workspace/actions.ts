"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { rematchWorkspaceTrends } from "@/lib/trends";
import { complianceAfterIndustryChange } from "@/lib/compliance";
import { getRepository } from "@/lib/data";
import { resolveActiveWorkspace } from "@/lib/auth/session";
import type { MessageKey } from "@/lib/i18n";
import { applyDetails } from "@/lib/onboarding/apply";
import { parseContact, parseDoctorRows } from "@/lib/onboarding/steps";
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
    const update = profileToWorkspaceUpdate(parsed.data);
    // Moving into or out of a regulated kind of business changes which advertising rules apply.
    const rules = complianceAfterIndustryChange(ctx.workspace.details.compliance, ctx.workspace.industry, parsed.data.industry);
    if (rules) update.details = { compliance: rules };
    await repo.updateWorkspace(ctx.workspace.id, update);
    // The post language and the place decide the trends and their language: refresh them now.
    const old = ctx.workspace;
    if (parsed.data.language !== old.brand.language || parsed.data.location !== old.location || parsed.data.industry !== old.industry) {
      const workspaceId = old.id;
      after(() => rematchWorkspaceTrends(workspaceId));
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to save workspace" };
  }

  revalidatePath("/", "layout");
  return { success: true };
}

export interface DetailsActionResult {
  success?: boolean;
  /** Message key, shown in the owner's language. */
  errorKey?: MessageKey;
  error?: string;
}

/** Saves contact, opening hours, doctors and the advertising-rule switches. Owners only. */
export async function updateBusinessDetailsAction(_prev: unknown, formData: FormData): Promise<DetailsActionResult> {
  const ctx = await resolveActiveWorkspace();
  if (ctx.mode !== "authenticated") return { error: "Sign in to edit your workspace." };
  if (ctx.role !== "OWNER") return { error: "Only workspace owners can edit these details." };

  const contact = parseContact(formData, { requireReach: false });
  if (!contact.ok) return { errorKey: contact.error };
  try {
    const repo = await getRepository();
    await applyDetails(repo, ctx.workspace, { contact: contact.value, doctors: parseDoctorRows(formData), aiMark: formData.has("aiMark"), doctorFooter: formData.has("doctorFooter") });
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to save" };
  }
  revalidatePath("/", "layout");
  return { success: true };
}
