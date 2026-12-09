import { ApiError, ok } from "@/lib/api";
import { resolveInbox, waFail } from "@/lib/whatsapp/api";

export const dynamic = "force-dynamic";

/** Marks a conversation as read (its unread count goes to zero). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await resolveInbox(req, { requireWrite: true });
    const { id } = await params;
    if (!(await ctx.store.getConversation(ctx.workspaceId, id))) throw new ApiError("Conversation not found", 404);
    await ctx.store.markConversationRead(ctx.workspaceId, id);
    return ok({ id });
  } catch (err) {
    return waFail(err);
  }
}
