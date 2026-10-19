import { after } from "next/server";
import { overridesFromHeaders } from "@/lib/ai/config";
import { fail, ok, resolveWorkspaceFromRequest, requireFeature } from "@/lib/api";
import { buildCoworkerBrief } from "@/lib/coworker/service";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** A brief stuck in "generating" this long is rebuilt on the next read. */
const STALE_MS = 3 * 60_000;

/** Latest brief. When there is none (or it died), starts building one and returns it as "generating". */
export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    await requireFeature(workspaceId, "coworker");
    const repo = await getRepository();
    const latest = await repo.getLatestBrief(workspaceId);
    const stale = latest?.status === "generating" && Date.now() - Date.parse(latest.updatedAt) > STALE_MS;
    if (latest && !stale) return ok(latest);
    // Building only touches this workspace's brief rows, so viewers and demo visitors may trigger it.
    return ok(await buildCoworkerBrief(workspaceId, overridesFromHeaders(req.headers)));
  } catch (err) {
    return fail(err);
  }
}

/** Rebuilds the brief in the background (fresh trends and web results). */
export async function POST(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    await requireFeature(workspaceId, "coworker");
    const overrides = overridesFromHeaders(req.headers);
    const repo = await getRepository();
    const placeholder = await repo.getLatestBrief(workspaceId);
    after(() => buildCoworkerBrief(workspaceId, overrides).catch((e) => console.error("[sitare/coworker]", e)));
    return ok({ started: true, previousId: placeholder?.id ?? null }, undefined, { status: 202 });
  } catch (err) {
    return fail(err);
  }
}
