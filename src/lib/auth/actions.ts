"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getRepository } from "@/lib/data";
import { DEMO_COOKIE } from "@/lib/demo/mode";
import { HOME_PATH } from "@/lib/features";
import { getCurrentUser, WORKSPACE_COOKIE } from "@/lib/auth/session";
import { createLocalAccount, createSessionToken, LOCAL_SESSION_COOKIE, localAuthEnabled, sessionCookieOptions, verifyLocalAccount } from "@/lib/auth/local";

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
    redirect(HOME_PATH);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: error.message };
  }

  // Clear demo cookie if any
  const cookieStore = await cookies();
  cookieStore.delete(DEMO_COOKIE);

  redirect(HOME_PATH);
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

  // Someone already signed in must sign out before creating another account.
  const current = await getCurrentUser();
  if (current) {
    return { error: `You're already signed in as ${current.email}. Sign out first to create a new account.` };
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
      // Without this the confirmation link lands on the project's default Site URL (often localhost).
      emailRedirectTo: `${await siteOrigin()}/auth/callback?next=/onboarding`,
    },
  });

  if (error) {
    return { error: error.message };
  }

  // Supabase hides duplicate emails: it returns a user with no identities and sends no mail.
  if (data.user && data.user.identities?.length === 0) {
    return { error: "An account with this email already exists. Please sign in instead." };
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

/** The public origin of this request, for links the auth provider sends the user back to. */
async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Starts Google sign-in. Needs the Google provider enabled in the Supabase project (see docs/guides/CONFIGURATION.md). */
export async function signInWithGoogleAction(): Promise<void> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${await siteOrigin()}/auth/callback` } });
  if (error || !data.url) redirect("/login?error=google_unavailable");
  redirect(data.url);
}

/** Emails a one-tap sign-in link: no password to remember. Creates the account the first time. */
export async function sendMagicLinkAction(_prev: unknown, formData: FormData): Promise<AuthActionResult> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "Email is required" };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${await siteOrigin()}/auth/callback`, shouldCreateUser: true } });
  if (error) return { error: error.message };
  return { success: true };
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

  redirect(HOME_PATH);
}
