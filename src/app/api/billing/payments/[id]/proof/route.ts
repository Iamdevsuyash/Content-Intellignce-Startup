import { ApiError, resolveWorkspaceFromRequest } from "@/lib/api";
import { getBillingStoreForSystem } from "@/lib/billing";
import { billingDeps, billingEnabled, billingFail, getBillingAdmin } from "@/lib/billing/server";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

/** The payment screenshot, for a billing admin or a member of the workspace that paid. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!billingEnabled()) throw new ApiError("Not found", 404);
    const { id } = await params;
    const admin = await getBillingAdmin();
    let payment;
    if (admin) {
      payment = await (await getBillingStoreForSystem()).getPaymentById(id);
    } else {
      const { workspaceId } = await resolveWorkspaceFromRequest(req);
      payment = await (await billingDeps(workspaceId)).store.getPayment(workspaceId, id);
    }
    if (!payment?.proofPath) throw new ApiError("Not found", 404);

    const storage = (await billingDeps()).storage;
    const bytes = await storage?.get(payment.proofPath);
    if (!bytes) throw new ApiError("Not found", 404);
    const ext = payment.proofPath.split(".").pop() ?? "";
    return new Response(Buffer.from(bytes), {
      headers: {
        "content-type": TYPES[ext] ?? "application/octet-stream",
        "content-disposition": "inline",
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (err) {
    return billingFail(err);
  }
}
