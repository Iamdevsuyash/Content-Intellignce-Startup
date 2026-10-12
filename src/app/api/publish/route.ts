import { after } from "next/server";
import { z } from "zod";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { describePublishConfig } from "@/lib/publish";
import { PublishRequestError, runPublication, startPublication } from "@/lib/publish/service";
import { PLATFORMS } from "@/lib/types";

export const dynamic = "force-dynamic";
/** Publishing runs after the response (see `after()`); this bounds it on hosts that honour it. */
export const maxDuration = 120;

const createSchema = z.object({
  generationId: z.string().min(1),
  platform: z.enum(PLATFORMS),
  /** ISO time at least 5 minutes ahead; omit to publish now. */
  scheduledFor: z.string().datetime({ offset: true }).optional(),
});

function requireFeature() {
  if (!FEATURES.publishing) throw new ApiError("Not found", 404);
}

/** Publications of the workspace, newest first, with whether publishing is set up. Optional `?generationId=`. */
export async function GET(req: Request) {
  try {
    requireFeature();
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const generationId = new URL(req.url).searchParams.get("generationId") ?? undefined;
    const repo = await getRepository();
    return ok(await repo.listPublications(workspaceId, { generationId, limit: 50 }), { publishing: describePublishConfig() });
  } catch (err) {
    return fail(err);
  }
}

/** Publish a finished post or video. Returns 202 with the queued publication; poll `GET /api/publish?generationId=`. */
export async function POST(req: Request) {
  try {
    requireFeature();
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    const input = await parseBody(req, createSchema);
    const publication = await startPublication(workspaceId, input);
    after(() => runPublication(workspaceId, publication.id));
    return ok(publication, undefined, { status: 202 });
  } catch (err) {
    return fail(err instanceof PublishRequestError ? new ApiError(err.message, err.status) : err);
  }
}
