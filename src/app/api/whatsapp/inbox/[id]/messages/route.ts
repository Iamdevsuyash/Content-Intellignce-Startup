import { ok, parseBody } from "@/lib/api";
import { requireClient, resolveInbox, waFail } from "@/lib/whatsapp/api";
import { replyToConversation } from "@/lib/whatsapp/inbox";
import { replyBody } from "@/lib/whatsapp/schemas";

export const dynamic = "force-dynamic";

/**
 * Sends a free-form reply. Refused (409) when more than 24 hours have passed since the customer last wrote.
 * When Meta refuses the message, the answer is still 201 with the stored message, whose status is "failed"
 * and whose `error` says why.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await resolveInbox(req, { requireWrite: true });
    const { client } = requireClient(ctx);
    const { id } = await params;
    const { text } = await parseBody(req, replyBody);
    const message = await replyToConversation({ store: ctx.store, client, workspaceId: ctx.workspaceId, actorId: ctx.userId }, id, text);
    return ok(message, undefined, { status: 201 });
  } catch (err) {
    return waFail(err);
  }
}
