import { ok } from "@/lib/api";
import { campaignDeps, resolveWa, waFail } from "@/lib/whatsapp/api";
import { cancelCampaign } from "@/lib/whatsapp/campaigns";

export const dynamic = "force-dynamic";

/** Stops a campaign. Recipients still waiting are skipped; messages already handed to Meta cannot be recalled. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const { id } = await params;
    return ok(await cancelCampaign(campaignDeps(ctx), id));
  } catch (err) {
    return waFail(err);
  }
}
