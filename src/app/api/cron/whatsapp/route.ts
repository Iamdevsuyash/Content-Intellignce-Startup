import { NextResponse } from "next/server";
import { rejectUnauthorizedCron } from "@/lib/cron";
import { FEATURES } from "@/lib/features";
import { getWaStoreForSystem } from "@/lib/whatsapp";
import { getCloudClient, resolveMarketingConfig } from "@/lib/whatsapp/cloud";
import { processDueWork, type ProcessSummary } from "@/lib/whatsapp/processor";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Drains WhatsApp campaign work: starts scheduled campaigns that are due and sends queued recipients in
 * bounded batches until nothing is due or time is nearly up (the next run continues). Every minute (vercel.json).
 * Safe to run from several workers at once: each recipient is claimed atomically and sent once.
 */
export async function GET(req: Request) {
  const denied = rejectUnauthorizedCron(req);
  if (denied) return denied;
  if (!FEATURES.whatsappMarketing) return NextResponse.json({ skipped: "WhatsApp marketing is off (feature flag)." });
  const cfg = resolveMarketingConfig();
  if (!cfg) return NextResponse.json({ skipped: "WHATSAPP_MARKETING_PROVIDER is not set." });
  const started = Date.now();
  const total: ProcessSummary = { recovered: 0, promoted: 0, claimed: 0, submitted: 0, retrying: 0, failed: 0, skipped: 0, paused: 0, completed: 0 };
  try {
    const store = await getWaStoreForSystem();
    const client = getCloudClient(cfg);
    let batches = 0;
    // Stop with time to spare; the next run picks up what was left.
    while (Date.now() - started < 240_000) {
      const s = await processDueWork({ store, client });
      batches++;
      for (const k of Object.keys(total) as (keyof ProcessSummary)[]) total[k] += s[k];
      if (s.claimed === 0) break;
    }
    return NextResponse.json({ batches, ...total });
  } catch (err) {
    console.error("[sitare/whatsapp-cron] failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "WhatsApp cron failed" }, { status: 500 });
  }
}
