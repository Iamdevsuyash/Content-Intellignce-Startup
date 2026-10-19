import { ApiError, fail, ok, parseBody, requireFeature, resolveWorkspaceFromRequest } from "@/lib/api";
import { appointmentPatchSchema, reminderText, whatsappLink } from "@/lib/appointments/service";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function gate(req: Request) {
  const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
  return requireFeature(workspaceId, "appointments");
}

/** Update status, time, follow-up date or notes. */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const workspace = await gate(req);
    const { id } = await params;
    const updated = await (await getRepository()).updateAppointment(workspace.id, id, await parseBody(req, appointmentPatchSchema));
    if (!updated) throw new ApiError("Appointment not found", 404);
    return ok(updated);
  } catch (err) {
    return fail(err);
  }
}

/** Marks a reminder as sent and returns the prefilled WhatsApp link for the front desk to open. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const workspace = await gate(req);
    const { id } = await params;
    const repo = await getRepository();
    const appt = (await repo.listAppointments(workspace.id)).find((a) => a.id === id);
    if (!appt) throw new ApiError("Appointment not found", 404);
    const customer = await repo.getCustomer(workspace.id, appt.customerId);
    if (!customer) throw new ApiError("Customer not found", 404);
    if (!customer.consentAt) throw new ApiError("This customer has not given consent to receive messages", 403);
    if (!customer.phone) throw new ApiError("Add the customer's WhatsApp number first", 422);
    const text = reminderText(workspace.name, customer, appt, workspace.timezone);
    const updated = await repo.updateAppointment(workspace.id, id, { remindedAt: new Date().toISOString() });
    return ok({ appointment: updated, text, whatsapp: whatsappLink(customer.phone, text) });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  try {
    const workspace = await gate(req);
    const { id } = await params;
    await (await getRepository()).deleteAppointment(workspace.id, id);
    return ok({ deleted: true });
  } catch (err) {
    return fail(err);
  }
}
