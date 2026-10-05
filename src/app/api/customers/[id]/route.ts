import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest, requireFeature } from "@/lib/api";
import { withPortal } from "@/lib/customers/http";
import { customerPatchSchema } from "@/lib/customers/schemas";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Customer with their full thread; opening it marks the customer's messages as read. */
export async function GET(req: Request, { params }: Ctx) {
  try {
    const { workspaceId, isDemo } = await resolveWorkspaceFromRequest(req);
    await requireFeature(workspaceId, "customers");
    const { id } = await params;
    const repo = await getRepository();
    const customer = await repo.getCustomer(workspaceId, id);
    if (!customer) throw new ApiError("Customer not found", 404);
    const messages = await repo.listCustomerMessages(workspaceId, id);
    if (!isDemo) await repo.markCustomerMessagesRead(workspaceId, id, ["customer"]);
    return ok({ customer: withPortal(req, customer), messages });
  } catch (err) {
    return fail(err);
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    await requireFeature(workspaceId, "customers");
    const { id } = await params;
    const { consent, ...body } = await parseBody(req, customerPatchSchema);
    const repo = await getRepository();
    const existing = await repo.getCustomer(workspaceId, id);
    if (!existing) throw new ApiError("Customer not found", 404);
    const consentPatch =
      consent === undefined
        ? {}
        : consent
          ? { consentAt: existing.consentAt ?? new Date().toISOString() }
          : { consentAt: null, consentNote: `Consent withdrawn ${new Date().toISOString().slice(0, 10)}` };
    const updated = await repo.updateCustomer(workspaceId, id, { ...body, ...consentPatch });
    if (!updated) throw new ApiError("Customer not found", 404);
    return ok(withPortal(req, updated));
  } catch (err) {
    return fail(err);
  }
}

/** Erases the customer and all their messages (right to erasure). */
export async function DELETE(req: Request, { params }: Ctx) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    await requireFeature(workspaceId, "customers");
    const { id } = await params;
    const repo = await getRepository();
    if (!(await repo.getCustomer(workspaceId, id))) throw new ApiError("Customer not found", 404);
    await repo.deleteCustomer(workspaceId, id);
    return ok({ deleted: true });
  } catch (err) {
    return fail(err);
  }
}
