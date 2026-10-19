import { ok } from "@/lib/api";
import { campaignDeps, resolveWa, waFail } from "@/lib/whatsapp/api";
import { resumeCampaign } from "@/lib/whatsapp/campaigns";

export const dynamic = "force-dynamic";

/** Continues a paused campaign once the WhatsApp account problem that paused it has been fixed. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const { id } = await params;
    return ok(await resumeCampaign(campaignDeps(ctx), id));
  } catch (err) {
    return waFail(err);
  }
}
