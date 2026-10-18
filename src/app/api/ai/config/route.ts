import { describeConfig } from "@/lib/ai/config";
import { complete } from "@/lib/ai/client";
import { AISecretError, resolveAIOverrides } from "@/lib/ai/workspace-secrets";
import { fail, ok, resolveWorkspaceFromRequest } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * Describe the active AI configuration for the caller's workspace (never returns raw keys: a
 * workspace key shows as its last 4 characters). A stored key that cannot be read is reported as
 * `secretError` so Settings can tell the owner, instead of the page failing.
 */
export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    try {
      return ok({ ...describeConfig(await resolveAIOverrides(req.headers, workspaceId)), secretError: null });
    } catch (err) {
      if (!(err instanceof AISecretError)) throw err;
      return ok({ ...describeConfig({ provider: "mock" }), secretError: err.message });
    }
  } catch (err) {
    return fail(err);
  }
}

/** Test the configured provider with a tiny prompt. */
export async function POST(req: Request) {
  const started = Date.now();
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const overrides = await resolveAIOverrides(req.headers, workspaceId);
    const res = await complete(
      { task: "ping", messages: [{ role: "user", content: "Reply with the single word: ready" }], maxTokens: 16, temperature: 0 },
      { overrides, attempts: 1, noFallback: true },
    );
    return ok({ okay: true, provider: res.provider, model: res.model, latencyMs: res.latencyMs, reply: res.text.trim().slice(0, 40) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return ok({ okay: false, error: message, latencyMs: Date.now() - started });
  }
}
