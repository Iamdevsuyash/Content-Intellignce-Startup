import { ok, parseBody } from "@/lib/api";
import { campaignDeps, resolveWa, waFail } from "@/lib/whatsapp/api";
import { createDraft } from "@/lib/whatsapp/campaigns";
import { loadOverview } from "@/lib/whatsapp/overview";
import { campaignBody } from "@/lib/whatsapp/schemas";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const ctx = await resolveWa(req);
    return ok((await loadOverview(ctx.store, ctx.workspaceId)).campaigns);
  } catch (err) {
    return waFail(err);
  }
}

/** Saves a campaign draft. Nothing is sent: launching is a separate, confirmed step. */
export async function POST(req: Request) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const body = await parseBody(req, campaignBody);
    return ok(await createDraft(campaignDeps(ctx), body), undefined, { status: 201 });
  } catch (err) {
    return waFail(err);
  }
}
