import { ApiError, parseBody, withAI, requireFeature } from "@/lib/api";
import { tipDraftRequestSchema } from "@/lib/customers/schemas";
import { draftCustomerTip } from "@/lib/customers/service";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Drafts a tip or reminder for the business to review. Nothing is sent. */
export async function POST(req: Request) {
  return withAI(req, async (ctx, overrides) => {
    await requireFeature(ctx.workspace.id, "customers");
    const body = await parseBody(req, tipDraftRequestSchema);
    const repo = await getRepository();
    const customer = body.customerId ? await repo.getCustomer(ctx.workspace.id, body.customerId) : null;
    if (body.customerId && !customer) throw new ApiError("Customer not found", 404);
    const r = await draftCustomerTip(ctx.workspace, body.topic, customer, body.kind, overrides);
    return { data: r.data, meta: r.meta };
  });
}
