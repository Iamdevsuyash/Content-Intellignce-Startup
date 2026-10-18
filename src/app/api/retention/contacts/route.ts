import { ApiError, fail, ok, parseBody } from "@/lib/api";
import { DuplicateContactError } from "@/lib/retention";
import { contactBodySchema, resolveRetention } from "@/lib/retention/api";
import { validateContactInput } from "@/lib/retention/validate";

export const dynamic = "force-dynamic";

/** All patients and customers of the workspace, by name. */
export async function GET(req: Request) {
  try {
    const { store, workspaceId } = await resolveRetention(req);
    return ok(await store.listContacts(workspaceId));
  } catch (err) {
    return fail(err);
  }
}

/** Add one contact. 409 when the phone number is already in the list. */
export async function POST(req: Request) {
  try {
    const { store, workspaceId, defaultLanguage } = await resolveRetention(req, { requireWrite: true });
    const body = await parseBody(req, contactBodySchema);
    const result = validateContactInput(body);
    if (!result.ok) throw new ApiError(result.error);
    return ok(await store.createContact(workspaceId, result.value, defaultLanguage), undefined, { status: 201 });
  } catch (err) {
    return fail(err instanceof DuplicateContactError ? new ApiError(err.message, 409) : err);
  }
}
