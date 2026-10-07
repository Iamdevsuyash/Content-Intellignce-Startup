import { NextResponse } from "next/server";
import { rejectUnauthorizedCron } from "@/lib/cron";
import { getRepository } from "@/lib/data";
import { runTrendMatch } from "@/lib/trends";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Matches stored trend signals to every workspace into live Trend rows. Every 6 hours (vercel.json). */
export async function GET(req: Request) {
  const denied = rejectUnauthorizedCron(req);
  if (denied) return denied;
  const repo = await getRepository();
  if (repo.kind !== "prisma") return NextResponse.json({ skipped: "No database configured (demo mode)." });
  try {
    return NextResponse.json(await runTrendMatch());
  } catch (err) {
    console.error("[sitare/trends] match failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Trend match failed" }, { status: 500 });
  }
}
