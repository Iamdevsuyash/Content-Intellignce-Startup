import { z } from "zod";
import { ApiError, fail, ok, parseBody } from "@/lib/api";
import { resolveRetention } from "@/lib/retention/api";
import { OUTREACH_KINDS, RETENTION_LANGUAGES } from "@/lib/retention/types";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  contactId: z.string().min(1),
  kind: z.enum(OUTREACH_KINDS),
  language: z.enum(RETENTION_LANGUAGES),
  /** The message as the owner edited it. */
  message: z.string().max(2000),
});

/** Records that the owner opened a message in WhatsApp, so the person leaves the list for a while. */
export async function POST(req: Request) {
  try {
    const { store, workspaceId } = await resolveRetention(req, { requireWrite: true });
    const input = await parseBody(req, bodySchema);
    const contact = await store.getContact(workspaceId, input.contactId);
    if (!contact) throw new ApiError("Contact not found", 404);
    if (contact.optedOutAt) throw new ApiError("This person has opted out of messages", 409);
    const entry = await store.recordOutreach(workspaceId, input);
    if (!entry) throw new ApiError("Contact not found", 404);
    return ok(entry, undefined, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
