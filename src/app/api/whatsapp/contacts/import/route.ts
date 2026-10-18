import { z } from "zod";
import { ok, parseBody } from "@/lib/api";
import { resolveWa, waFail } from "@/lib/whatsapp/api";
import { importContacts } from "@/lib/whatsapp/contacts";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  /** The CSV file's text. */
  csv: z.string().min(1).max(2_000_000),
  /** Validate and count only; nothing is saved. */
  dryRun: z.boolean().optional(),
});

/**
 * Imports contacts from CSV text. Bad rows (and repeats of a number already in the file) come back with line numbers
 * and are skipped; good rows are saved: new numbers are added, known numbers are updated, an opt-out is never cleared
 * and consent is taken only from the file's consent column (blank means unknown, and unknown is not messaged).
 */
export async function POST(req: Request) {
  try {
    const ctx = await resolveWa(req, { requireWrite: true });
    const { csv, dryRun } = await parseBody(req, bodySchema);
    return ok(await importContacts({ store: ctx.store, workspaceId: ctx.workspaceId, actorId: ctx.userId }, csv, dryRun));
  } catch (err) {
    return waFail(err);
  }
}
