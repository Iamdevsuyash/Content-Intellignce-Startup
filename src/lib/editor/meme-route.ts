/**
 * `POST /api/editor/meme`: `preview` draws a meme card as the export will (read-only, so it works in demo
 * mode) and `post` draws it and saves it as an image asset (needs write access). The logic lives here, with the
 * flag and the access check passed in, so tests can exercise it without a browser session; the route file only
 * wires them. It builds its own JSON responses (same `{ data }` and `{ error }` shapes as `@/lib/api`) so it does
 * not pull the session code in. Server-only.
 */
import "server-only";
import type { resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { memeBodySchema } from "./meme-templates";
import { MemeError, drawMemePost, saveMemePost } from "./meme-service";

export interface MemeRouteDeps {
  /** The `videoEditor` flag. */
  enabled: boolean;
  resolve: typeof resolveWorkspaceFromRequest;
}

const json = (body: unknown, status: number) => Response.json(body, { status });

/** Errors from the resolver (`ApiError`) and the service carry the HTTP status they deserve. */
function failure(err: unknown): Response {
  const status = (err as { status?: unknown } | null)?.status;
  if (err instanceof Error && typeof status === "number") return json({ error: err.message }, status);
  console.error("[sitare/api]", err);
  return json({ error: err instanceof Error ? err.message : "Unexpected error" }, 500);
}

export async function handleMemeRequest(req: Request, deps: MemeRouteDeps): Promise<Response> {
  try {
    if (!deps.enabled) throw new MemeError("The video editor is not enabled.", 404);
    const parsed = memeBodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new MemeError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), 400);
    const { action, ...input } = parsed.data;
    const { workspaceId } = await deps.resolve(req, { requireWrite: action === "post" });
    const workspace = await (await getRepository()).getWorkspace(workspaceId);
    if (!workspace) throw new MemeError("This workspace could not be found.", 404);

    if (action === "preview") {
      const drawn = await drawMemePost(workspace, input);
      if (!drawn) throw new MemeError("Fill in the blanks to see this card.");
      return new Response(Buffer.from(drawn.image.bytes), { headers: { "content-type": drawn.image.mimeType, "cache-control": "no-store" } });
    }
    const saved = await saveMemePost(workspace, input);
    if (!saved) throw new MemeError("Fill in the blanks to make this post.");
    return json({ data: saved }, 201);
  } catch (err) {
    return failure(err);
  }
}
