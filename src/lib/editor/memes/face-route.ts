/**
 * The famous-picture routes of the meme suggestions:
 * - `GET /api/editor/memes/faces?format=` lists a format's famous pictures (read-only, so the demo shows them too);
 * - `GET /api/editor/memes/faces/image?format=&face=` sends a small copy of one, fetched by the server from the search
 *   engine's copy, so the browser only ever talks to us and only pictures the search found are fetched;
 * - `POST /api/editor/memes/faces` `{ format, face }` saves the picture the owner picked to their Brand Assets, with
 *   its credit line, so it can go in a meme (write access).
 * The logic lives here, with the flag, the access check and `fetch` passed in, so tests run it without a session or a
 * network; the route files only wire them. Server-only.
 */
import "server-only";
import { z } from "zod";
import type { resolveWorkspaceFromRequest } from "@/lib/api";
import { saveCreditedImageAsset } from "@/lib/assets/service";
import type { Asset } from "@/lib/types";
import { MEME_FORMATS } from "./catalogue";
import { downloadMemeFace, findMemeFace, getMemeFaces, thumbAt, type MemeFace } from "./faces";

export interface FaceRouteDeps {
  /** The `videoEditor` flag. */
  enabled: boolean;
  resolve: typeof resolveWorkspaceFromRequest;
  fetchImpl?: typeof fetch;
}

/** A famous picture as the browser sees it: its words and credit, and our address for its preview. */
export interface PublicMemeFace {
  id: string;
  dialogue: string;
  title: string;
  host: string;
  pageUrl: string;
  /** `GET /api/editor/memes/faces/image?…`. */
  image: string;
}

export interface SavedMemeFace {
  asset: Asset;
  face: PublicMemeFace;
}

/** Width of the preview copy (shown about 120 px wide, so sharp on a phone). */
const PREVIEW_WIDTH = 360;

class FaceError extends Error {
  constructor(
    message: string,
    readonly status = 422,
  ) {
    super(message);
    this.name = "FaceError";
  }
}

const json = (body: unknown, status: number) => Response.json(body, { status });

function failure(err: unknown): Response {
  const status = (err as { status?: unknown } | null)?.status;
  if (err instanceof Error && typeof status === "number") return json({ error: err.message }, status);
  console.error("[sitare/api]", err);
  return json({ error: err instanceof Error ? err.message : "Unexpected error" }, 500);
}

const formatId = z.string().min(1).max(60).refine((id) => MEME_FORMATS.some((f) => f.id === id), "Unknown meme format.");
const faceId = z.string().regex(/^[0-9a-f]{12}$/, "Unknown picture.");
const listQuery = z.object({ format: formatId });
const faceQuery = z.object({ format: formatId, face: faceId });

const parse = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new FaceError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), 400);
  return parsed.data;
};

const toPublic = (formatKey: string, face: MemeFace): PublicMemeFace => ({
  id: face.id,
  dialogue: face.dialogue,
  title: face.title,
  host: face.host,
  pageUrl: face.pageUrl,
  image: `/api/editor/memes/faces/image?${new URLSearchParams({ format: formatKey, face: face.id })}`,
});

/** The picture from the cache, searching again when this server has not seen it (a restart, another instance). */
async function faceOf(format: string, face: string, deps: FaceRouteDeps): Promise<MemeFace> {
  let found = findMemeFace(format, face);
  if (!found) {
    await getMemeFaces(format, { fetchImpl: deps.fetchImpl });
    found = findMemeFace(format, face);
  }
  if (!found) throw new FaceError("That picture is not available any more. Pick another one.", 404);
  return found;
}

export async function handleFacesList(req: Request, deps: FaceRouteDeps): Promise<Response> {
  try {
    if (!deps.enabled) throw new FaceError("The video editor is not enabled.", 404);
    const { format } = parse(listQuery, Object.fromEntries(new URL(req.url).searchParams));
    await deps.resolve(req);
    const result = await getMemeFaces(format, { fetchImpl: deps.fetchImpl });
    return json({ data: { formatId: format, live: result.live, faces: result.faces.map((f) => toPublic(format, f)) } }, 200);
  } catch (err) {
    return failure(err);
  }
}

export async function handleFaceImage(req: Request, deps: FaceRouteDeps): Promise<Response> {
  try {
    if (!deps.enabled) throw new FaceError("The video editor is not enabled.", 404);
    const { format, face } = parse(faceQuery, Object.fromEntries(new URL(req.url).searchParams));
    await deps.resolve(req);
    const found = await faceOf(format, face, deps);
    const res = await (deps.fetchImpl ?? fetch)(thumbAt(found, PREVIEW_WIDTH), { signal: AbortSignal.timeout(15_000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) throw new FaceError("The picture could not be loaded.", 502);
    return new Response(new Uint8Array(await res.arrayBuffer()), { headers: { "content-type": type, "cache-control": "private, max-age=86400" } });
  } catch (err) {
    return failure(err);
  }
}

export async function handleFaceSave(req: Request, deps: FaceRouteDeps): Promise<Response> {
  try {
    if (!deps.enabled) throw new FaceError("The video editor is not enabled.", 404);
    const { format, face } = parse(faceQuery, await req.json().catch(() => null));
    const { workspaceId } = await deps.resolve(req, { requireWrite: true });
    const found = await faceOf(format, face, deps);
    const meme = MEME_FORMATS.find((f) => f.id === format)!;
    const picture = await downloadMemeFace(found, { fetchImpl: deps.fetchImpl }).catch(() => {
      throw new FaceError("The picture could not be downloaded. Try another one.", 502);
    });
    const asset = await saveCreditedImageAsset(workspaceId, picture.bytes, {
      type: "photo",
      description: `Famous meme picture: ${found.dialogue || meme.name} (${meme.origin})`.slice(0, 500),
      tags: ["meme-face", meme.id, `source:${found.host}`],
      attribution: `${meme.origin}. Found on ${found.host}: ${found.pageUrl || found.imageUrl}`,
    });
    const saved: SavedMemeFace = { asset, face: toPublic(format, found) };
    return json({ data: saved }, 201);
  } catch (err) {
    return failure(err);
  }
}
