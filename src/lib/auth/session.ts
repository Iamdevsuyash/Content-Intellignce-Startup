import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DEMO_WORKSPACE_ID, getRepository } from "@/lib/data";
import { getSessionMode } from "@/lib/demo/mode";
import { LOCAL_SESSION_COOKIE, localAuthEnabled, readSessionToken } from "./local";
import type { ActiveWorkspaceContext, User, WorkspaceRole } from "@/lib/types";

export const WORKSPACE_COOKIE = "sitare_workspace_id";

/**
 * Returns the currently authenticated user from Supabase session,
 * syncing their record with the PostgreSQL User table.
 */
export async function getCurrentUser(): Promise<User | null> {
  if (localAuthEnabled()) {
    const local = readSessionToken((await cookies()).get(LOCAL_SESSION_COOKIE)?.value);
    if (!local) return null;
    const repo = await getRepository();
    return repo.upsertUser({ id: local.id, email: local.email, fullName: local.fullName ?? local.email.split("@")[0] });
  }
  try {
    const supabase = await createClient();
    const {
      data: { user: authUser },
      error,
    } = await supabase.auth.getUser();

    if (error || !authUser) return null;

    const repo = await getRepository();
    const synced = await repo.upsertUser({
      id: authUser.id,
      email: authUser.email ?? "",
      fullName:
        (authUser.user_metadata?.full_name as string | undefined) ??
        (authUser.user_metadata?.name as string | undefined) ??
        authUser.email?.split("@")[0] ??
        null,
      avatarUrl: (authUser.user_metadata?.avatar_url as string | undefined) ?? null,
      emailVerified: Boolean(authUser.email_confirmed_at),
    });

    return synced;
  } catch (err: unknown) {
    const digest = (err as { digest?: string })?.digest;
    if (digest?.startsWith("NEXT_") || digest === "DYNAMIC_SERVER_USAGE") {
      throw err;
    }
    console.error("Failed to resolve current user:", err);
    return null;
  }
}

/**
 * Resolves active workspace context:
 * - If user is logged in: returns their active workspace and memberships, or triggers onboarding.
 * - If user is in demo mode: returns demo workspace.
 * - If user is unauthenticated: returns unauthenticated state.
 */
export async function resolveActiveWorkspace(options?: {
  preferredWorkspaceId?: string;
}): Promise<ActiveWorkspaceContext> {
  const repo = await getRepository();
  const user = await getCurrentUser();

  if (user) {
    const memberships = await repo.getUserWorkspaces(user.id);

    if (memberships.length === 0) {
      return {
        mode: "onboarding",
        user,
        workspace: null,
        role: null,
        memberships: [],
      };
    }

    const cookieStore = await cookies();
    const cookieWsId = cookieStore.get(WORKSPACE_COOKIE)?.value;
    const targetWsId = options?.preferredWorkspaceId ?? cookieWsId;

    const active = memberships.find((m) => m.workspace.id === targetWsId) ?? memberships[0];

    return {
      mode: "authenticated",
      user,
      workspace: active.workspace,
      role: active.role,
      memberships,
    };
  }

  // Check demo mode
  const mode = await getSessionMode();
  if (mode === "demo") {
    const demoWs = await repo.getWorkspace(DEMO_WORKSPACE_ID);
    if (demoWs) {
      return {
        mode: "demo",
        user: null,
        workspace: demoWs,
        role: "VIEWER",
        memberships: [],
      };
    }
  }

  return {
    mode: "unauthenticated",
    user: null,
    workspace: null,
    role: null,
    memberships: [],
  };
}

/**
 * Server-side guard for app pages.
 * Enforces authentication or demo mode, redirecting to /login or /onboarding when required.
 */
export async function requireWorkspace(options: { allowDemo?: boolean } = { allowDemo: true }) {
  const ctx = await resolveActiveWorkspace();

  if (ctx.mode === "unauthenticated") {
    redirect("/login");
  }

  if (ctx.mode === "onboarding") {
    redirect("/onboarding");
  }

  if (ctx.mode === "demo" && !options.allowDemo) {
    redirect("/login?message=signin_required");
  }

  return ctx;
}

/**
 * Verifies if a user has access to a specific workspace and returns their role.
 */
export async function verifyWorkspaceAccess(
  userId: string,
  workspaceId: string
): Promise<{ hasAccess: boolean; role: WorkspaceRole | null }> {
  const repo = await getRepository();
  const role = await repo.getUserMembership(userId, workspaceId);
  return {
    hasAccess: role !== null,
    role,
  };
}
