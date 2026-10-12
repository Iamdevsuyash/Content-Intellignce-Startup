import { NextResponse } from "next/server";
import { rejectUnauthorizedCron } from "@/lib/cron";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { syncPublicationInsights } from "@/lib/publish/insights";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Reads how published posts are doing and updates the posts that recommendations learn from. Every 6 hours (vercel.json). */
export async function GET(req: Request) {
  const denied = rejectUnauthorizedCron(req);
  if (denied) return denied;
  if (!FEATURES.performance) return NextResponse.json({ skipped: "Performance sync is off (feature flag)." });
  const repo = await getRepository();
  if (repo.kind !== "prisma") return NextResponse.json({ skipped: "No database configured (demo mode)." });
  try {
    // Stop with time to spare; the next run picks up what was left.
    return NextResponse.json(await syncPublicationInsights({ deadline: Date.now() + 240_000 }));
  } catch (err) {
    console.error("[sitare/insights] sync failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Insights sync failed" }, { status: 500 });
  }
}
