import { ApiError, ok, parseBody } from "@/lib/api";
import { campaignDeps, resolveWa, waFail } from "@/lib/whatsapp/api";
import { deleteDraft, updateDraft } from "@/lib/whatsapp/campaigns";
import { actualCost } from "@/lib/whatsapp/pricing";
import { campaignBody } from "@/lib/whatsapp/schemas";

export const dynamic = "force-dynamic";

interface Params {
  params: Promise<{ id: string }>;
}

/** The campaign with its numbers (derived from recipient rows only), its template and costs. */
export async function GET(req: Request, { params }: Params) {
  try {
    const ctx = await resolveWa(req);
    const { id } = await params;
    const campaign = await ctx.store.getCampaign(ctx.workspaceId, id);
    if (!campaign) throw new ApiError("Campaign not found", 404);
    const [stats, template] = await Promise.all([ctx.store.getCampaignStats(ctx.workspaceId, id), ctx.store.getTemplate(ctx.workspaceId, campaign.templateId)]);
    return ok({ campaign, template, stats, estimatedCost: campaign.estimatedCost, actualCost: actualCost(stats.billable, ctx.pricing), currency: ctx.pricing?.currency ?? campaign.costCurrency });
  } catch (err) {
    return waFail(err);
  }
}

export async function PATCH(req: Request, { params }: Params) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const { id } = await params;
    return ok(await updateDraft(campaignDeps(ctx), id, await parseBody(req, campaignBody)));
  } catch (err) {
    return waFail(err);
  }
}

export async function DELETE(req: Request, { params }: Params) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const { id } = await params;
    await deleteDraft(campaignDeps(ctx), id);
    return ok({ id });
  } catch (err) {
    return waFail(err);
  }
}
