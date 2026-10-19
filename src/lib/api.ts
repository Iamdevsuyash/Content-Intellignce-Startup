import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { ZodType } from "zod";
import type { AIRequestOverrides } from "@/lib/ai/config";
import { AISecretError, resolveAIOverrides } from "@/lib/ai/workspace-secrets";
import { loadWorkspaceContext, type WorkspaceContext } from "@/lib/ai/context";
import { DEMO_WORKSPACE_ID, getRepository } from "@/lib/data";
import { getCurrentUser, WORKSPACE_COOKIE } from "@/lib/auth/session";
import { getSessionMode } from "@/lib/demo/mode";
import { FEATURES, hasFeature, moduleEnabled, PLANS, requiredPlan, type FeatureKey } from "@/lib/plans";
import type { WorkspaceRole } from "@/lib/types";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

export function ok<T>(data: T, meta?: unknown, init?: ResponseInit) {
  return NextResponse.json({ data, meta }, init);
}

export function fail(err: unknown) {
  if (err instanceof ApiError || err instanceof AISecretError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error("[sitare/api]", err);
  const message = err instanceof Error ? err.message : "Unexpected error";
  return NextResponse.json({ error: message }, { status: 500 });
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new ApiError("Invalid JSON body");
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    throw new ApiError(`Validation failed: ${result.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ")}`);
  }
  return result.data;
}

export interface ResolvedWorkspaceRequest {
  workspaceId: string;
  userId: string | null;
  role: WorkspaceRole;
  isDemo: boolean;
}

/**
 * Resolves and verifies access to the requested workspace:
 * - Authenticated user: must be a member of the workspace; if not, returns 403 Forbidden. A cookie naming a workspace
 *   they are not in is ignored (first workspace), an explicit `?workspace=` or header is not.
 * - Demo mode: read-only access to DEMO_WORKSPACE_ID; write operations require sign-in.
 */
export async function resolveWorkspaceFromRequest(
  req: Request,
  options?: { requireWrite?: boolean; allowDemoWrite?: boolean }
): Promise<ResolvedWorkspaceRequest> {
  const url = new URL(req.url);
  const cookieStore = await cookies();
  const explicit = url.searchParams.get("workspace") ?? req.headers.get("x-sitare-workspace");
  const cookieId = cookieStore.get(WORKSPACE_COOKIE)?.value;
  const candidate = explicit ?? cookieId;

  const user = await getCurrentUser();

  if (user) {
    const repo = await getRepository();
    const memberships = await repo.getUserWorkspaces(user.id);
    if (memberships.length === 0) {
      throw new ApiError("No workspaces found for this user. Please complete onboarding.", 403);
    }

    // A workspace asked for by name must be the user's. A stale cookie (another account, a deleted workspace) is not
    // a request: fall back to the first workspace, as the pages do (`resolveActiveWorkspace`), so files still load.
    const targetId = explicit ?? (memberships.some((m) => m.workspace.id === cookieId) ? cookieId! : memberships[0].workspace.id);
    const membership = memberships.find((m) => m.workspace.id === targetId);

    if (!membership) {
      throw new ApiError("Forbidden: You do not have access to this workspace", 403);
    }

    if (options?.requireWrite && membership.role === "VIEWER") {
      throw new ApiError("Forbidden: Viewer role cannot modify workspace resources", 403);
    }

    return {
      workspaceId: targetId,
      userId: user.id,
      role: membership.role,
      isDemo: false,
    };
  }

  // Unauthenticated: check demo mode
  const mode = await getSessionMode();
  if (mode === "demo" && (!candidate || candidate === DEMO_WORKSPACE_ID)) {
    if (options?.requireWrite && !(options.allowDemoWrite && (await demoWritesAllowed()))) {
      throw new ApiError("Unauthorized: Please sign in to create or modify data", 401);
    }
    return {
      workspaceId: DEMO_WORKSPACE_ID,
      userId: null,
      role: "VIEWER",
      isDemo: true,
    };
  }

  throw new ApiError("Unauthorized: Authentication required", 401);
}

/**
 * Demo visitors may run write-type features that only touch their own in-memory data (e.g.
 * content generation) when the in-memory dataset is active, or when SITARE_DEMO_GENERATION=true.
 */
export async function demoWritesAllowed() {
  if (process.env.SITARE_DEMO_GENERATION === "false") return false;
  if (process.env.SITARE_DEMO_GENERATION === "true") return true;
  return (await getRepository()).kind === "static";
}

/** Legacy helper, wraps resolveWorkspaceFromRequest */
export async function workspaceIdFrom(req: Request): Promise<string> {
  const resolved = await resolveWorkspaceFromRequest(req);
  return resolved.workspaceId;
}

/** Common wrapper for AI route handlers: loads context + AI overrides, catches errors. */
export async function withAI<T>(req: Request, fn: (ctx: WorkspaceContext, overrides: AIRequestOverrides) => Promise<{ data: T; meta: unknown }>) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const ctx = await loadWorkspaceContext(workspaceId);
    const overrides = await resolveAIOverrides(req.headers, workspaceId);
    const result = await fn(ctx, overrides);
    return ok(result.data, result.meta);
  } catch (err) {
    return fail(err);
  }
}

/**
 * Plan gate for API routes: throws 402 with an upgrade message when the workspace's plan does
 * not include the feature (or 404 when the feature is not offered to its segment).
 */
export async function requireFeature(workspaceId: string, key: FeatureKey) {
  if (!moduleEnabled(key)) throw new ApiError("Not found", 404);
  const workspace = await (await getRepository()).getWorkspace(workspaceId);
  if (!workspace) throw new ApiError("Workspace not found", 404);
  if (hasFeature(workspace, key)) return workspace;
  const plan = requiredPlan(workspace.industry, key);
  if (!plan) throw new ApiError(`${FEATURES[key].label} is not available for this type of business`, 404);
  throw new ApiError(`${FEATURES[key].label} is part of the ${PLANS[plan].name} plan. Upgrade in Settings → Plan.`, 402);
}
