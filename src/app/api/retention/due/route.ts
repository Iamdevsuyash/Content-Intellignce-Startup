import { fail, ok } from "@/lib/api";
import { resolveRetention } from "@/lib/retention/api";
import { buildDueList, COOLDOWN_HOURS } from "@/lib/retention/queue";

export const dynamic = "force-dynamic";

/** Who to contact today, why, and the message and WhatsApp link ready for each. */
export async function GET(req: Request) {
  try {
    const { store, workspaceId, clinic, timeZone, reviewUrl } = await resolveRetention(req);
    const now = new Date();
    const longestCooldown = Math.max(...Object.values(COOLDOWN_HOURS));
    const [contacts, history] = await Promise.all([store.listContacts(workspaceId), store.listOutreach(workspaceId, new Date(now.getTime() - longestCooldown * 3_600_000))]);
    return ok(buildDueList(contacts, history, { now, timeZone, clinic, reviewUrl }));
  } catch (err) {
    return fail(err);
  }
}
