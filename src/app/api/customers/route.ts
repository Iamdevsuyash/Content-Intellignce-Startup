import { fail, ok, parseBody, resolveWorkspaceFromRequest, requireFeature } from "@/lib/api";
import { withPortal } from "@/lib/customers/http";
import { customerCreateSchema } from "@/lib/customers/schemas";
import { newAccessToken } from "@/lib/customers/service";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Customers with unread counts (messages from the customer the business has not opened). */
export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    await requireFeature(workspaceId, "customers");
    const repo = await getRepository();
    const customers = await repo.listCustomers(workspaceId);
    const rows = await Promise.all(
      customers.map(async (c) => {
        const msgs = await repo.listCustomerMessages(workspaceId, c.id, { limit: 50 });
        return { ...withPortal(req, c), unread: msgs.filter((m) => m.sender === "customer" && !m.readAt).length, lastMessageAt: msgs.at(-1)?.createdAt ?? null };
      }),
    );
    return ok(rows);
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    await requireFeature(workspaceId, "customers");
    const body = await parseBody(req, customerCreateSchema);
    const repo = await getRepository();
    const customer = await repo.createCustomer(workspaceId, {
      name: body.name,
      phone: body.phone,
      email: body.email,
      notes: body.notes,
      tags: body.tags,
      consentAt: new Date().toISOString(),
      consentNote: body.consentNote || "Consent confirmed by the business when adding the customer",
      accessToken: newAccessToken(),
    });
    return ok(withPortal(req, customer), undefined, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
