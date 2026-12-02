import { z } from "zod";
import { ok, parseBody } from "@/lib/api";
import { billingDeps, billingFail, requireBillingAdmin } from "@/lib/billing/server";
import { decidePayment } from "@/lib/billing/service";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ decision: z.enum(["approve", "reject"]), note: z.string().max(500).optional() });

/** Billing admins: approve a payment found in the bank statement, or reject it with a reason. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireBillingAdmin();
    const { id } = await params;
    const { decision, note } = await parseBody(req, bodySchema);
    const result = await decidePayment(await billingDeps(), { paymentId: id, adminId: admin.id, decision, note });
    return ok(result);
  } catch (err) {
    return billingFail(err);
  }
}
