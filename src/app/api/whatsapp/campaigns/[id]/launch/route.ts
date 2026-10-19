import { ok, parseBody } from "@/lib/api";
import { campaignDeps, requireClient, resolveWa, waFail } from "@/lib/whatsapp/api";
import { launchCampaign } from "@/lib/whatsapp/campaigns";
import { launchBody } from "@/lib/whatsapp/schemas";

export const dynamic = "force-dynamic";

/**
 * Sends now or schedules. "Now" queues every eligible recipient and returns at once: the messages are sent by the
 * worker in short batches (cron, or the page's "send next batch"), never inside this request. No subscription plan
 * or quota is consulted; Meta's own limits show up per message if they apply.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    requireClient(ctx);
    const { id } = await params;
    const how = await parseBody(req, launchBody);
    return ok(await launchCampaign(campaignDeps(ctx), id, how));
  } catch (err) {
    return waFail(err);
  }
}
