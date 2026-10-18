import { ok } from "@/lib/api";
import { campaignDeps, resolveWa, waFail } from "@/lib/whatsapp/api";
import { previewCampaign } from "@/lib/whatsapp/campaigns";

export const dynamic = "force-dynamic";

/** What launching would do right now: the rendered message, who receives it, who is skipped and why, the estimate, and anything blocking it. Sends nothing. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await resolveWa(req);
    const { id } = await params;
    return ok(await previewCampaign(campaignDeps(ctx), id));
  } catch (err) {
    return waFail(err);
  }
}
