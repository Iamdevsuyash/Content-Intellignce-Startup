"use server";

import { getTrendStore } from "@/lib/trend-intel/store";
import { buildWorkspaceLocation } from "@/lib/trend-intel/workspace-location";
import { after } from "next/server";
import { buildCoworkerBrief } from "@/lib/coworker/service";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getRepository } from "@/lib/data";
import { DEMO_COOKIE } from "@/lib/demo/mode";
import { getCurrentUser, WORKSPACE_COOKIE } from "@/lib/auth/session";
import { createLocalAccount, createSessionToken, LOCAL_SESSION_COOKIE, localAuthEnabled, sessionCookieOptions, verifyLocalAccount } from "@/lib/auth/local";
import type { Industry, Platform } from "@/lib/types";

export interface AuthActionResult {
  success?: boolean;
  error?: string;
}

export async function signInAction(prevState: unknown, formData: FormData): Promise<AuthActionResult> {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  if (!email || !password) {
    return { error: "Email and password are required" };
  }

  if (localAuthEnabled()) {
    const user = verifyLocalAccount(email, password);
    if (!user) return { error: "Invalid email or password" };
    const cookieStore = await cookies();
    cookieStore.set(LOCAL_SESSION_COOKIE, createSessionToken(user.id), sessionCookieOptions);
    cookieStore.delete(DEMO_COOKIE);
    redirect("/dashboard");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: error.message };
  }

  // Clear demo cookie if any
  const cookieStore = await cookies();
  cookieStore.delete(DEMO_COOKIE);

  redirect("/dashboard");
}

export async function signUpAction(prevState: unknown, formData: FormData): Promise<AuthActionResult> {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const fullName = formData.get("fullName") as string;

  if (!email || !password) {
    return { error: "Email and password are required" };
  }

  if (password.length < 6) {
    return { error: "Password must be at least 6 characters long" };
  }

  if (localAuthEnabled()) {
    let userId: string;
    try {
      userId = createLocalAccount(email, password, fullName || null).id;
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Could not create the account" };
    }
    const cookieStore = await cookies();
    cookieStore.set(LOCAL_SESSION_COOKIE, createSessionToken(userId), sessionCookieOptions);
    cookieStore.delete(DEMO_COOKIE);
    redirect("/onboarding");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
      },
    },
  });

  if (error) {
    return { error: error.message };
  }

  // If email confirmation is required and session is null
  if (data.user && !data.session) {
    return {
      success: true,
      error: "Account created! Please check your email to confirm your account, then sign in.",
    };
  }

  // Clear demo cookie
  const cookieStore = await cookies();
  cookieStore.delete(DEMO_COOKIE);

  redirect("/onboarding");
}

export async function signOutAction() {
  const cookieStore = await cookies();
  if (localAuthEnabled()) {
    cookieStore.delete(LOCAL_SESSION_COOKIE);
  } else {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }

  cookieStore.delete(WORKSPACE_COOKIE);
  cookieStore.delete(DEMO_COOKIE);

  redirect("/login");
}

export async function switchWorkspaceAction(workspaceId: string) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const repo = await getRepository();
  const role = await repo.getUserMembership(user.id, workspaceId);
  if (!role) {
    throw new Error("You do not have access to this workspace");
  }

  const cookieStore = await cookies();
  cookieStore.set(WORKSPACE_COOKIE, workspaceId, {
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });

  redirect("/dashboard");
}

export async function createWorkspaceAction(prevState: unknown, formData: FormData): Promise<AuthActionResult> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const name = (formData.get("name") as string)?.trim();
  const industry = (formData.get("industry") as Industry) ?? "healthcare-clinic";
  const location = (formData.get("location") as string)?.trim() ?? "India";
  const description = (formData.get("description") as string)?.trim() ?? "";
  const handle = (formData.get("handle") as string)?.trim() ?? `@${name.toLowerCase().replace(/\s+/g, "")}`;
  const platformsSelected = formData.getAll("platforms") as Platform[];
  const platforms = platformsSelected.length > 0 ? platformsSelected : ["instagram" as Platform];

  if (!name) {
    return { error: "Business name is required" };
  }

  try {
    const repo = await getRepository();
    const ws = await repo.createWorkspace(user.id, {
      name,
      industry,
      location,
      description: description || `${name} - ${industry}`,
      handle: handle.startsWith("@") ? handle : `@${handle}`,
      followers: 0,
      platforms,
      timezone: "Asia/Kolkata",
      // New businesses start on Growth so the co-worker and customer assistant work from day one.
      plan: "growth",
    });

    // Hyper-local service area (PIN, city, languages…) when the form collected it.
    await saveOnboardingLocation(ws.id, formData);

    // Start the business co-worker right away: its first brief is ready by the time they look.
    after(() => buildCoworkerBrief(ws.id).catch((e) => console.error("[sitare/coworker]", e)));

    const cookieStore = await cookies();
    cookieStore.set(WORKSPACE_COOKIE, ws.id, {
      path: "/",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create workspace";
    return { error: message };
  }

  redirect("/coworker?welcome=1");
}

/** Reads the `loc_*` fields from the onboarding form and stores a confirmed service area. Never fails onboarding. */
async function saveOnboardingLocation(workspaceId: string, formData: FormData) {
  try {
    const num = (k: string) => {
      const v = formData.get(k);
      return typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined;
    };
    const str = (k: string) => (typeof formData.get(k) === "string" ? (formData.get(k) as string).trim() : "");
    const input = buildWorkspaceLocation({
      pincode: str("loc_pincode") || undefined,
      stateCode: str("loc_stateCode") || undefined,
      city: str("loc_city") || undefined,
      district: str("loc_district") || undefined,
      locality: str("loc_locality") || undefined,
      languages: formData.getAll("loc_languages").map(String),
      serviceRadiusKm: num("loc_radius"),
      lat: num("loc_lat"),
      lng: num("loc_lng"),
      confirm: true,
    });
    if (input) await (await getTrendStore()).upsertPrimaryLocation(workspaceId, input);
  } catch (err) {
    console.warn("[sitare/onboarding] could not save the service area:", err instanceof Error ? err.message : err);
  }
}
