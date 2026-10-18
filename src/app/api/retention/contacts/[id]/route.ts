import { ApiError, fail, ok, parseBody } from "@/lib/api";
import { DuplicateContactError } from "@/lib/retention";
import { contactPatchSchema, resolveRetention } from "@/lib/retention/api";
import { validatePatch } from "@/lib/retention/validate";

export const dynamic = "force-dynamic";

interface Params {
  params: Promise<{ id: string }>;
}

/** Edit a contact. Send only the fields that change; `optedOut: true` stops all messages to them. */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const { store, workspaceId } = await resolveRetention(req, { requireWrite: true });
    const { id } = await params;
    const { optedOut, ...fields } = await parseBody(req, contactPatchSchema);
    const current = await store.getContact(workspaceId, id);
    if (!current) throw new ApiError("Contact not found", 404);
    const result = validatePatch(current, fields);
    if (!result.ok) throw new ApiError(result.error);
    const updated = await store.updateContact(workspaceId, id, { ...result.value, ...(optedOut === undefined ? {} : { optedOut }) });
    if (!updated) throw new ApiError("Contact not found", 404);
    return ok(updated);
  } catch (err) {
    return fail(err instanceof DuplicateContactError ? new ApiError(err.message, 409) : err);
  }
}

export async function DELETE(req: Request, { params }: Params) {
  try {
    const { store, workspaceId } = await resolveRetention(req, { requireWrite: true });
    const { id } = await params;
    if (!(await store.getContact(workspaceId, id))) throw new ApiError("Contact not found", 404);
    await store.deleteContact(workspaceId, id);
    return ok({ id });
  } catch (err) {
    return fail(err);
  }
}
