import { ok } from "@/lib/api";
import { resolveInbox, waFail } from "@/lib/whatsapp/api";
import { listInbox } from "@/lib/whatsapp/inbox";

export const dynamic = "force-dynamic";

/** The workspace's conversations, newest first, with contact names, unread counts and reply windows. */
export async function GET(req: Request) {
  try {
    const ctx = await resolveInbox(req);
    return ok(await listInbox(ctx.store, ctx.workspaceId));
  } catch (err) {
    return waFail(err);
  }
}
