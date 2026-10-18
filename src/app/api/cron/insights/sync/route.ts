import { NextResponse } from "next/server";
import { rejectUnauthorizedCron } from "@/lib/cron";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { syncPublicationInsights } from "@/lib/publish/insights";
import { syncAccountSnapshots } from "@/lib/publish/snapshots";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Reads how published posts are doing and updates the posts that recommendations learn from, then
 * writes today's account-level snapshot into `DailyMetric`. Every 6 hours (vercel.json).
 *
 * `?backfill=1` (optionally `&days=60` and `&workspaceId=…`) runs only the snapshots, asking the
 * provider for as much account history as it has (at most 90 days): run it once after connecting an account.
 */
export async function GET(req: Request) {
  const denied = rejectUnauthorizedCron(req);
  if (denied) return denied;
  if (!FEATURES.performance) return NextResponse.json({ skipped: "Performance sync is off (feature flag)." });
  const repo = await getRepository();
  if (repo.kind !== "prisma") return NextResponse.json({ skipped: "No database configured (demo mode)." });
  const params = new URL(req.url).searchParams;
  const backfill = ["1", "true"].includes(params.get("backfill") ?? "");
  const days = Number(params.get("days")) || undefined;
  const workspaceId = params.get("workspaceId") || undefined;
  const started = Date.now();
  try {
    // Stop with time to spare; the next run picks up what was left.
    if (backfill) return NextResponse.json({ snapshots: await syncAccountSnapshots({ backfill, days, workspaceId, deadline: started + 270_000 }) });
    const insights = await syncPublicationInsights({ deadline: started + 180_000 });
    return NextResponse.json({ ...insights, snapshots: await syncAccountSnapshots({ deadline: started + 270_000 }) });
  } catch (err) {
    console.error("[sitare/insights] sync failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Insights sync failed" }, { status: 500 });
  }
}
