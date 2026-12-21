import { z } from "zod";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { businessWhatsApp, getWaLinkStore, publicOrigin, type WaLink } from "@/lib/wa-links";
import { getOrCreateLink } from "@/lib/wa-links/service";

export const dynamic = "force-dynamic";

const withUrl = (req: Request, link: WaLink) => ({ ...link, url: `${publicOrigin(req)}/w/${link.code}` });

/** A post's WhatsApp link (null until made) and whether the business has a number for it to open. */
export async function GET(req: Request) {
  try {
    if (!FEATURES.waLinks) throw new ApiError("Not found", 404);
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const generationId = new URL(req.url).searchParams.get("generationId")?.trim();
    if (!generationId) throw new ApiError("generationId is required");
    const [link, number] = await Promise.all([(await getWaLinkStore(workspaceId)).findByGeneration(workspaceId, generationId), businessWhatsApp(workspaceId)]);
    return ok({ link: link ? withUrl(req, link) : null, hasNumber: Boolean(number) });
  } catch (err) {
    return fail(err);
  }
}

const bodySchema = z.object({ generationId: z.string().min(1).max(100) });

/** Makes the post's link (or returns the one it has). */
export async function POST(req: Request) {
  try {
    if (!FEATURES.waLinks) throw new ApiError("Not found", 404);
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const { generationId } = await parseBody(req, bodySchema);
    const repo = await getRepository();
    const [generation, workspace] = await Promise.all([repo.getGeneration(workspaceId, generationId), repo.getWorkspace(workspaceId)]);
    if (!generation || !workspace) throw new ApiError("Post not found", 404);
    const language = workspace.brand.language.toLowerCase().startsWith("hi") ? "hi" : "en";
    const link = await getOrCreateLink(await getWaLinkStore(workspaceId), { workspaceId, generationId, topic: generation.input.topic, language });
    return ok(withUrl(req, link));
  } catch (err) {
    return fail(err);
  }
}
