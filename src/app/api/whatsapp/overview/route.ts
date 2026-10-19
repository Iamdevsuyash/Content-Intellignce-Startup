import { ok } from "@/lib/api";
import { resolveWa, waFail } from "@/lib/whatsapp/api";
import { loadOverview } from "@/lib/whatsapp/overview";

export const dynamic = "force-dynamic";

/** Everything the WhatsApp page shows: setup state, account, templates, contacts, campaigns with their numbers. */
export async function GET(req: Request) {
  try {
    const ctx = await resolveWa(req);
    return ok(await loadOverview(ctx.store, ctx.workspaceId));
  } catch (err) {
    return waFail(err);
  }
}
