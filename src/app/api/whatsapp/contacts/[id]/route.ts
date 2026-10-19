import { ok, parseBody } from "@/lib/api";
import { resolveWa, waFail } from "@/lib/whatsapp/api";
import { editContact, removeContact } from "@/lib/whatsapp/contacts";
import { contactBody } from "@/lib/whatsapp/schemas";

export const dynamic = "force-dynamic";

interface Params {
  params: Promise<{ id: string }>;
}

/** Edits a contact. Send only the fields that change. Changing `consentStatus` is deliberate and audited (see editContact). */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const { id } = await params;
    return ok(await editContact({ store: ctx.store, workspaceId: ctx.workspaceId, actorId: ctx.userId }, id, await parseBody(req, contactBody)));
  } catch (err) {
    return waFail(err);
  }
}

export async function DELETE(req: Request, { params }: Params) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const { id } = await params;
    await removeContact({ store: ctx.store, workspaceId: ctx.workspaceId, actorId: ctx.userId }, id);
    return ok({ id });
  } catch (err) {
    return waFail(err);
  }
}
