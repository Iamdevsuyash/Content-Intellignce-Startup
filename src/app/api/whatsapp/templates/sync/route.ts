import { ok } from "@/lib/api";
import { syncTemplates } from "@/lib/whatsapp/connection";
import { requireClient, resolveWa, waFail } from "@/lib/whatsapp/api";

export const dynamic = "force-dynamic";

/** Pulls the account's templates and their approval status from Meta. Templates are created and approved in Meta Business Manager. */
export async function POST(req: Request) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const { client } = requireClient(ctx);
    return ok(await syncTemplates({ store: ctx.store, client, workspaceId: ctx.workspaceId }));
  } catch (err) {
    return waFail(err);
  }
}
