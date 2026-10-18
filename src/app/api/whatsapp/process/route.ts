import { ok } from "@/lib/api";
import { requireClient, resolveWa, waFail } from "@/lib/whatsapp/api";
import { processDueWork } from "@/lib/whatsapp/processor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Sends this workspace's next batch (at most 25 messages) so a campaign moves along while the page is open, without
 * waiting for the cron. Bounded and safe to call repeatedly or alongside the cron: each recipient is claimed once.
 */
export async function POST(req: Request) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const { client } = requireClient(ctx);
    return ok(await processDueWork({ store: ctx.store, client, workspaceId: ctx.workspaceId }));
  } catch (err) {
    return waFail(err);
  }
}
