import { describeConfig, overridesFromHeaders } from "@/lib/ai/config";
import { complete } from "@/lib/ai/client";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Describe the active AI configuration (never returns raw keys). */
export async function GET(req: Request) {
  try {
    return ok(describeConfig(overridesFromHeaders(req.headers)));
  } catch (err) {
    return fail(err);
  }
}

/** Test the configured provider with a tiny prompt. */
export async function POST(req: Request) {
  const overrides = overridesFromHeaders(req.headers);
  const started = Date.now();
  try {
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
