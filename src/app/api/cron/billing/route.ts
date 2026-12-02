import { NextResponse } from "next/server";
import { rejectUnauthorizedCron } from "@/lib/cron";
import { billingDeps, billingEnabled } from "@/lib/billing/server";
import { syncAllWorkspacePlans } from "@/lib/billing/service";

export const dynamic = "force-dynamic";

/** Daily (vercel.json): moves workspaces whose paid period and grace days are over back to the default plan. */
export async function GET(req: Request) {
  const denied = rejectUnauthorizedCron(req);
  if (denied) return denied;
  if (!billingEnabled()) return NextResponse.json({ skipped: "Billing is off (feature flags plans/billing)." });
  try {
    return NextResponse.json(await syncAllWorkspacePlans(await billingDeps()));
  } catch (err) {
    console.error("[sitare/billing-cron] failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Billing cron failed" }, { status: 500 });
  }
}
