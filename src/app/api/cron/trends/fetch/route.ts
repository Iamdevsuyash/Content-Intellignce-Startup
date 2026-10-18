import { NextResponse } from "next/server";
import { rejectUnauthorizedCron } from "@/lib/cron";
import { getRepository } from "@/lib/data";
import { runTrendFetch } from "@/lib/trends";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Polls the free trend sources into TrendSignal rows. Hourly (vercel.json). */
export async function GET(req: Request) {
  const denied = rejectUnauthorizedCron(req);
  if (denied) return denied;
  const repo = await getRepository();
  if (repo.kind !== "prisma") return NextResponse.json({ skipped: "No database configured (demo mode)." });
  try {
    return NextResponse.json(await runTrendFetch());
  } catch (err) {
    console.error("[sitare/trends] fetch failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Trend fetch failed" }, { status: 500 });
  }
}
