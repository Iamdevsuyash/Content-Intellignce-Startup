import { NextResponse } from "next/server";
import { rejectUnauthorizedCron } from "@/lib/cron";
import { trendDiagnostics } from "@/lib/trends/diagnostics";

export const dynamic = "force-dynamic";

/**
 * Read-only trend quality report: per-source signals, the candidates each workspace would be
 * offered, and the signals its live trends came from. `?workspace=<id>` limits it to one workspace.
 * Same bearer-token protection as the cron routes; makes no AI call.
 */
export async function GET(req: Request) {
  const denied = rejectUnauthorizedCron(req);
  if (denied) return denied;
  try {
    return NextResponse.json(await trendDiagnostics({ workspaceId: new URL(req.url).searchParams.get("workspace") ?? undefined }));
  } catch (err) {
    console.error("[sitare/trends] diagnostics failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Trend diagnostics failed" }, { status: 500 });
  }
}
