import { ApiError, fail, ok, parseBody, requireFeature, resolveWorkspaceFromRequest } from "@/lib/api";
import { appointmentSchema, appointmentStats, followUpsDue } from "@/lib/appointments/service";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Appointments (default: last 30 days → next 30 days) with customer names, stats and follow-ups due. */
export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    await requireFeature(workspaceId, "appointments");
    const repo = await getRepository();
    const url = new URL(req.url);
    const now = Date.now();
    const from = url.searchParams.get("from") ?? new Date(now - 30 * 86_400_000).toISOString();
    const to = url.searchParams.get("to") ?? new Date(now + 30 * 86_400_000).toISOString();
    const [all, customers] = await Promise.all([repo.listAppointments(workspaceId), repo.listCustomers(workspaceId)]);
    const names = new Map(customers.map((c) => [c.id, { name: c.name, phone: c.phone }]));
    const inRange = all.filter((a) => a.startsAt >= from && a.startsAt < to).map((a) => ({ ...a, customer: names.get(a.customerId) ?? { name: "Deleted", phone: "" } }));
    const followUps = followUpsDue(all, customers).map((f) => ({ ...f, phone: names.get(f.customerId)?.phone ?? "" }));
    return ok({ appointments: inRange, stats: appointmentStats(all), followUps });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    await requireFeature(workspaceId, "appointments");
    const body = await parseBody(req, appointmentSchema);
    const repo = await getRepository();
    if (!(await repo.getCustomer(workspaceId, body.customerId))) throw new ApiError("Customer not found", 404);
    return ok(await repo.createAppointment(workspaceId, body), undefined, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
