import { z } from "zod";
import { ApiError, fail, ok, parseBody } from "@/lib/api";
import { resolveRetention } from "@/lib/retention/api";
import { parseContactsCsv } from "@/lib/retention/csv";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  /** The CSV file's text. */
  csv: z.string().min(1).max(2_000_000),
  /** Validate and count only; nothing is saved. */
  dryRun: z.boolean().optional(),
});

/**
 * Import a patient list from CSV text. Bad rows are returned with their line numbers and skipped;
 * good rows are saved (new numbers are added, known numbers are updated, opt-outs are kept).
 */
export async function POST(req: Request) {
  try {
    const { store, workspaceId, timeZone, defaultLanguage } = await resolveRetention(req, { requireWrite: true });
    const { csv, dryRun } = await parseBody(req, bodySchema);
    const parsed = parseContactsCsv(csv, timeZone);
    if (parsed.rows.length === 0 && parsed.errors.length > 0 && parsed.errors.every((e) => e.line === 1)) throw new ApiError(parsed.errors[0].message);
    if (dryRun) return ok({ ready: parsed.rows.length, created: 0, updated: 0, errors: parsed.errors });
    const result = await store.upsertContacts(workspaceId, parsed.rows.map((r) => r.value), defaultLanguage);
    return ok({ ready: parsed.rows.length, ...result, errors: parsed.errors });
  } catch (err) {
    return fail(err);
  }
}
