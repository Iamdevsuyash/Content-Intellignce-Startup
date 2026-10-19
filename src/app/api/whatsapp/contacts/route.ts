import { ok, parseBody } from "@/lib/api";
import { resolveWa, waFail } from "@/lib/whatsapp/api";
import { addContact } from "@/lib/whatsapp/contacts";
import { contactBody } from "@/lib/whatsapp/schemas";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const ctx = await resolveWa(req);
    return ok(await ctx.store.listContacts(ctx.workspaceId));
  } catch (err) {
    return waFail(err);
  }
}

/** Adds a contact. Consent defaults to "unknown" (not messaged); recording an opt-in needs where it came from. */
export async function POST(req: Request) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const contact = await addContact({ store: ctx.store, workspaceId: ctx.workspaceId, actorId: ctx.userId }, await parseBody(req, contactBody));
    return ok(contact, undefined, { status: 201 });
  } catch (err) {
    return waFail(err);
  }
}
