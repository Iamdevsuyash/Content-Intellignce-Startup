import { ApiError, ok } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { billingDeps, billingFail, requireBillingAdmin } from "@/lib/billing/server";
import { toPublicPayment } from "@/lib/billing/service";
import { PAYMENT_STATUSES, type PaymentStatus } from "@/lib/billing/types";

export const dynamic = "force-dynamic";

/** Billing admins: payments by status (default pending), with each workspace's name. */
export async function GET(req: Request) {
  try {
    await requireBillingAdmin();
    const status = new URL(req.url).searchParams.get("status") ?? "pending";
    if (!(PAYMENT_STATUSES as readonly string[]).includes(status)) throw new ApiError("Unknown status");
    const { store } = await billingDeps();
    const rows = await store.listPaymentsByStatus(status as PaymentStatus, 200);
    const repo = await getRepository();
    const names = new Map<string, string>();
    for (const id of new Set(rows.map((r) => r.workspaceId))) names.set(id, (await repo.getWorkspace(id))?.name ?? "(deleted)");
    return ok({ payments: rows.map((r) => ({ ...toPublicPayment(r), workspaceName: names.get(r.workspaceId) ?? "" })) });
  } catch (err) {
    return billingFail(err);
  }
}
