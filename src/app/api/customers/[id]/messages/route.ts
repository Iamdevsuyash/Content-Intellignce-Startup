import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest, requireFeature } from "@/lib/api";
import { isRegulatedHealth } from "@/lib/coworker/playbooks";
import { siteOrigin } from "@/lib/customers/http";
import { sendMessageSchema } from "@/lib/customers/schemas";
import { portalPath, shareLinks } from "@/lib/customers/service";
import { getRepository } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Sends a tip, reminder, note or prescription to a consented customer. Returns share links. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId, userId } = await resolveWorkspaceFromRequest(req, { requireWrite: true, allowDemoWrite: true });
    await requireFeature(workspaceId, "customers");
    const { id } = await params;
    const body = await parseBody(req, sendMessageSchema);
    const repo = await getRepository();
    const [customer, workspace] = await Promise.all([repo.getCustomer(workspaceId, id), repo.getWorkspace(workspaceId)]);
    if (!customer || !workspace) throw new ApiError("Customer not found", 404);
    if (!customer.consentAt) throw new ApiError("This customer has not given (or has withdrawn) consent to receive messages", 403);
    if (body.kind === "prescription" && !isRegulatedHealth(workspace.industry)) throw new ApiError("Prescriptions can only be sent by healthcare workspaces", 403);
    if (body.kind === "prescription") await requireFeature(workspaceId, "prescriptions");

    const message = await repo.addCustomerMessage(workspaceId, id, {
      kind: body.kind,
      sender: "business",
      title: body.title,
      body: body.body,
      data: body.kind === "prescription" ? body.prescription : {},
      createdById: userId,
    });
    const url = `${siteOrigin(req)}${portalPath(customer)}`;
    return ok({ message, share: shareLinks(customer, url, message.title, workspace.name), portalUrl: url }, undefined, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
