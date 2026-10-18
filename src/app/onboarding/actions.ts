"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, WORKSPACE_COOKIE } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { getLocale } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n";
import { applyContact, applyDoctors, applyLook, applyOffering, findInProgress, goBack, startOnboarding, updateBusiness } from "@/lib/onboarding/apply";
import { parseBusiness, parseContact, parseDoctors, parseLook, parseOffering, type StepResult } from "@/lib/onboarding/steps";
import { getTrendStore } from "@/lib/trend-intel/store";
import { buildWorkspaceLocation } from "@/lib/trend-intel/workspace-location";
import type { Workspace } from "@/lib/types";

export interface StepState {
  /** Message key for what went wrong; shown in the owner's language. */
  error?: MessageKey;
}

/** The signed-in user and the workspace they are still setting up (null before step 1). */
async function context() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const repo = await getRepository();
  const workspace = findInProgress(await repo.getUserWorkspaces(user.id));
  return { user, repo, workspace };
}

/** Runs a step on the workspace in progress; a missing one sends the owner back to step 1. */
async function onWorkspace<T>(formData: FormData, parse: (fd: FormData) => StepResult<T>, apply: (ctx: Awaited<ReturnType<typeof context>> & { workspace: Workspace }, value: T) => Promise<unknown>): Promise<StepState> {
  const ctx = await context();
  if (!ctx.workspace) redirect("/onboarding");
  const parsed = parse(formData);
  if (!parsed.ok) return { error: parsed.error };
  try {
    await apply({ ...ctx, workspace: ctx.workspace }, parsed.value);
  } catch (err) {
    console.error("[sitare/onboarding] could not save step", err);
    return { error: "onboarding.saveError" };
  }
  redirect("/onboarding");
}

/** Step 1: creates the workspace, or updates it when the owner comes back to this step. */
export async function businessAction(_prev: StepState, formData: FormData): Promise<StepState> {
  const { user, repo, workspace } = await context();
  const parsed = parseBusiness(formData);
  if (!parsed.ok) return { error: parsed.error };
  const v = parsed.value;
  try {
    if (workspace) {
      await updateBusiness(repo, workspace, v);
    } else {
      const created = await startOnboarding(repo, user.id, v, await getLocale());
      (await cookies()).set(WORKSPACE_COOKIE, created.id, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
    }
  } catch (err) {
    console.error("[sitare/onboarding] could not save business", err);
    return { error: "onboarding.saveError" };
  }
  redirect("/onboarding");
}

export async function offeringAction(_prev: StepState, formData: FormData): Promise<StepState> {
  return onWorkspace(formData, parseOffering, ({ repo, workspace }, v) => applyOffering(repo, workspace, v));
}

export async function contactAction(_prev: StepState, formData: FormData): Promise<StepState> {
  return onWorkspace(formData, parseContact, async ({ repo, workspace }, v) => {
    const updated = await applyContact(repo, workspace, v);
    await seedServiceArea(updated, v.pincode);
  });
}

/**
 * Places the business for local trends from its PIN code and city. Saved unconfirmed: the Trends
 * page asks the owner to confirm it and pick customer languages. Keeps an area the owner already
 * confirmed, and never fails onboarding.
 */
async function seedServiceArea(workspace: Workspace, pincode: string) {
  try {
    const store = await getTrendStore();
    if ((await store.getPrimaryLocation(workspace.id))?.confirmedAt) return;
    const { city, locality } = workspace.details.address;
    const input = buildWorkspaceLocation({ pincode: pincode || undefined, city: city || undefined, locality: locality || undefined });
    if (input) await store.upsertPrimaryLocation(workspace.id, input);
  } catch (err) {
    console.warn("[sitare/onboarding] could not save the service area:", err instanceof Error ? err.message : err);
  }
}

export async function doctorsAction(_prev: StepState, formData: FormData): Promise<StepState> {
  return onWorkspace(formData, parseDoctors, ({ repo, workspace }, v) => applyDoctors(repo, workspace, v));
}

/** The last step; the workspace counts as set up from here on. */
export async function lookAction(_prev: StepState, formData: FormData): Promise<StepState> {
  const ctx = await context();
  if (!ctx.workspace) redirect("/onboarding");
  const parsed = parseLook(formData);
  if (!parsed.ok) return { error: parsed.error };
  try {
    await applyLook(ctx.repo, ctx.workspace, parsed.value);
  } catch (err) {
    console.error("[sitare/onboarding] could not finish", err);
    return { error: "onboarding.saveError" };
  }
  redirect("/onboarding?done=1");
}

export async function backAction(): Promise<void> {
  const { repo, workspace } = await context();
  if (workspace) await goBack(repo, workspace);
  redirect("/onboarding");
}
