import { z } from "zod";
import { ok, parseBody } from "@/lib/api";
import { billingDeps, billingFail, requireBillingAdmin } from "@/lib/billing/server";
import { recordReceivedPayment } from "@/lib/billing/service";
import { ADMIN_RECORD_METHODS } from "@/lib/billing/types";
import { PLAN_IDS } from "@/lib/plans";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  workspaceId: z.string().min(1),
  plan: z.enum(PLAN_IDS),
  months: z.number().int(),
  method: z.enum(ADMIN_RECORD_METHODS),
  amountInr: z.number().int(),
  reference: z.string().max(80),
  payerName: z.string().max(120),
  paidOn: z.string().max(10),
  note: z.string().max(500).optional(),
});

/** Billing admins: record money received outside the owner's QR flow. Created approved; the plan starts or renews. */
export async function POST(req: Request) {
  try {
    const admin = await requireBillingAdmin();
    const body = await parseBody(req, bodySchema);
    return ok(await recordReceivedPayment(await billingDeps(), { ...body, adminId: admin.id }));
  } catch (err) {
    return billingFail(err);
  }
}
