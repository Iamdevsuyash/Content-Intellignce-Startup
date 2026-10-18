import { after } from "next/server";
import { z } from "zod";
import { overridesFromHeaders } from "@/lib/ai/config";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { failIfStaleScan, runTrendScan, startTrendScan } from "@/lib/trend-intel";
import { FEATURES } from "@/lib/features";

export const dynamic = "force-dynamic";
/** The scan runs after the response; scrapers + matching take ~20–60 s. */
export const maxDuration = 300;

/** A finished scan younger than this is returned instead of scraping again (unless forced). */
const FRESH_MS = 15 * 60_000;

/** Latest live trend scan for the workspace (null if none yet). Poll while status is "running". */
export async function GET(req: Request) {
  try {
    if (!FEATURES.trends) throw new ApiError("Not found", 404);
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const scan = await (await getRepository()).getLatestTrendScan(workspaceId);
    return ok(scan ? await failIfStaleScan(scan) : null);
  } catch (err) {
    return fail(err);
  }
}

const bodySchema = z.object({ force: z.boolean().optional() }).default({});

/** Starts a scan in the background, or returns the running / still-fresh one. */
export async function POST(req: Request) {
  try {
    if (!FEATURES.trends) throw new ApiError("Not found", 404);
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    const { force } = await parseBody(req, bodySchema).catch(() => ({ force: false }));
    const repo = await getRepository();
    const latest = await repo.getLatestTrendScan(workspaceId);
    const current = latest ? await failIfStaleScan(latest) : null;
    const workspace = await repo.getWorkspace(workspaceId);
    const sameLocation = current?.location === workspace?.location;
    if (current?.status === "running" && sameLocation) return ok(current, undefined, { status: 202 });
    if (!force && current?.status === "ready" && sameLocation && Date.now() - Date.parse(current.createdAt) < FRESH_MS) return ok(current);

    const scan = await startTrendScan(workspaceId);
    const overrides = overridesFromHeaders(req.headers);
    after(() => runTrendScan(workspaceId, scan.id, { overrides }).catch((e) => console.error("[sitare/trends]", e)));
    return ok(scan, undefined, { status: 202 });
  } catch (err) {
    return fail(err);
  }
}
