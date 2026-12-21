import { ok } from "@/lib/api";
import { resolveInbox, waFail } from "@/lib/whatsapp/api";
import { loadThread } from "@/lib/whatsapp/inbox";

export const dynamic = "force-dynamic";

/** One conversation: its latest messages (oldest first), the matching contact and whether a free-form reply is allowed. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await resolveInbox(req);
    const { id } = await params;
    return ok(await loadThread(ctx.store, ctx.workspaceId, id));
  } catch (err) {
    return waFail(err);
  }
}
