import { NextResponse } from "next/server";
import { rejectUnauthorizedCron } from "@/lib/cron";
import { getRepository } from "@/lib/data";
import { runWeightsJob } from "@/lib/trend-intel/weights-job";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Nightly: recompute source reliability and ranking weights (needs CRON_SECRET; see docs/reference/TREND_PIPELINE.md). */
export async function GET(req: Request) {
  const denied = rejectUnauthorizedCron(req);
  if (denied) return denied;
  const repo = await getRepository();
  if (repo.kind !== "prisma") return NextResponse.json({ skipped: "No database configured (demo mode)." });
  try {
    return NextResponse.json(await runWeightsJob());
  } catch (err) {
    console.error("[sitare/trends] weights job failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Weights job failed" }, { status: 500 });
  }
}
