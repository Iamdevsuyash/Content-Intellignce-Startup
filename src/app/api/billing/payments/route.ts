import { ApiError, ok, resolveWorkspaceFromRequest } from "@/lib/api";
import { MAX_UPLOAD_BYTES } from "@/lib/assets/upload";
import { billingDeps, billingEnabled, billingFail } from "@/lib/billing/server";
import { submitPayment } from "@/lib/billing/service";
import { PLAN_IDS, type PlanId } from "@/lib/plans";

export const dynamic = "force-dynamic";

/**
 * The owner reports a UPI payment (multipart form: plan, months, reference, payerName, payerVpa, paidOn,
 * optional `proof` image). It is saved as pending; the plan changes only when a billing admin approves it.
 * Signed-in owners only: demo visitors cannot pay.
 */
export async function POST(req: Request) {
  try {
    if (!billingEnabled()) throw new ApiError("Not found", 404);
    const { workspaceId, userId, role, isDemo } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    if (isDemo || !userId) throw new ApiError("Sign in to pay for a plan.", 401);
    if (role !== "OWNER") throw new ApiError("Only the workspace owner can pay for the plan.", 403);

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new ApiError("Send the payment as a form.");
    }
    const text = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
    const plan = text("plan");
    if (!PLAN_IDS.includes(plan as PlanId)) throw new ApiError("Choose a plan.");

    const file = form.get("proof");
    let proof: Uint8Array | null = null;
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(`The screenshot must be ${MAX_UPLOAD_BYTES / 1024 / 1024} MB or smaller.`);
      proof = new Uint8Array(await file.arrayBuffer());
    }

    const deps = await billingDeps(workspaceId);
    const payment = await submitPayment(deps, {
      workspaceId,
      userId,
      plan: plan as PlanId,
      months: Number(text("months")),
      reference: text("reference"),
      payerName: text("payerName"),
      payerVpa: text("payerVpa"),
      paidOn: text("paidOn"),
      proof,
    });
    return ok({ payment }, undefined, { status: 201 });
  } catch (err) {
    return billingFail(err);
  }
}
