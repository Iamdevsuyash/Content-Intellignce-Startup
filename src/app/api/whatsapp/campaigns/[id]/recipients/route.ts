import { ApiError, ok } from "@/lib/api";
import { resolveWa, waFail } from "@/lib/whatsapp/api";
import type { RecipientStatus } from "@/lib/whatsapp/types";

export const dynamic = "force-dynamic";

const STATUSES: RecipientStatus[] = ["queued", "sending", "submitted", "sent", "delivered", "read", "failed", "skipped"];

/** Per-recipient results with Meta's error code and reason where a message failed. `?status=failed&limit=100&offset=0`. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await resolveWa(req);
    const { id } = await params;
    if (!(await ctx.store.getCampaign(ctx.workspaceId, id))) throw new ApiError("Campaign not found", 404);
    const q = new URL(req.url).searchParams;
    const status = q.get("status") as RecipientStatus | null;
    if (status && !STATUSES.includes(status)) throw new ApiError("Unknown status filter");
    const limit = Math.min(500, Math.max(1, Number(q.get("limit")) || 100));
    const offset = Math.max(0, Number(q.get("offset")) || 0);
    const [rows, contacts] = await Promise.all([ctx.store.listRecipients(ctx.workspaceId, id, { status: status ?? undefined, limit, offset }), ctx.store.listContacts(ctx.workspaceId)]);
    const names = new Map(contacts.map((c) => [c.id, c.name]));
    // The raw provider response stays on the server; the browser gets what a person needs to act.
    return ok(rows.map((r) => ({ ...r, providerResponse: undefined, contactName: names.get(r.contactId) ?? "(removed)" })));
  } catch (err) {
    return waFail(err);
  }
}
