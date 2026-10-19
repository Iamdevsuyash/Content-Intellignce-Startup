import { fail, ok, parseBody, resolveWorkspaceFromRequest, requireFeature } from "@/lib/api";
import { broadcastSchema } from "@/lib/customers/schemas";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Sends one tip/reminder/note to many customers. Customers without consent are skipped. */
export async function POST(req: Request) {
  try {
    const { workspaceId, userId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    await requireFeature(workspaceId, "customers");
    const body = await parseBody(req, broadcastSchema);
    const repo = await getRepository();
    const all = await repo.listCustomers(workspaceId);
    const targets = all.filter((c) => (!body.customerIds || body.customerIds.includes(c.id)) && (!body.tag || c.tags.includes(body.tag)));
    const consented = targets.filter((c) => c.consentAt);
    for (const c of consented) {
      await repo.addCustomerMessage(workspaceId, c.id, { kind: body.kind, sender: "business", title: body.title, body: body.body, data: {}, createdById: userId });
    }
    return ok({ sent: consented.length, skippedNoConsent: targets.length - consented.length });
  } catch (err) {
    return fail(err);
  }
}
