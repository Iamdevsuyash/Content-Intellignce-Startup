import { after } from "next/server";
import { z } from "zod";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { rematchWorkspaceTrends } from "@/lib/trends";
import { buildWorkspaceLocation, locationFromFreeText, SERVICE_RADIUS_OPTIONS } from "@/lib/trends/location/workspace-location";

export const dynamic = "force-dynamic";
/** The trend re-match runs after the response (see `after()`); one model call for this workspace. */
export const maxDuration = 120;

/** The workspace's service area: the confirmed one, or a draft derived from the free-text location. */
export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const repo = await getRepository();
    const stored = await repo.getWorkspaceLocation(workspaceId);
    if (stored) return ok({ location: stored, confirmed: Boolean(stored.confirmedAt) });
    const workspace = await repo.getWorkspace(workspaceId);
    const draft = workspace ? locationFromFreeText(workspace.location) : null;
    return ok({ location: draft, confirmed: false });
  } catch (err) {
    return fail(err);
  }
}

const schema = z.object({
  pincode: z.string().regex(/^[1-9]\d{5}$/).optional(),
  stateCode: z.string().regex(/^IN-[A-Z]{2}$/).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  district: z.string().trim().max(80).optional(),
  locality: z.string().trim().max(80).optional(),
  languages: z.array(z.string().regex(/^[a-z]{2,3}$/)).max(6).optional(),
  serviceRadiusKm: z.number().refine((n) => (SERVICE_RADIUS_OPTIONS as readonly number[]).includes(n)).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

/** Saves and confirms the service area; also keeps the legacy free-text location in step. */
export async function PUT(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req, { requireWrite: true });
    const body = await parseBody(req, schema);
    const input = buildWorkspaceLocation({ ...body, confirm: true });
    if (!input) throw new ApiError("Add a PIN code or a city and state.", 400);
    const repo = await getRepository();
    const before = await repo.getWorkspaceLocation(workspaceId);
    const saved = await repo.saveWorkspaceLocation(workspaceId, input);
    await repo.updateWorkspace(workspaceId, { location: `${saved.cityCanonical}, ${saved.stateName}` });
    // A new place or customer languages changes which trends fit and whether they show in Hinglish.
    if (!before || before.stateCode !== saved.stateCode || before.cityCanonical !== saved.cityCanonical || !sameSet(before.customerLanguages, saved.customerLanguages)) {
      after(() => rematchWorkspaceTrends(workspaceId));
    }
    return ok({ location: saved, confirmed: true });
  } catch (err) {
    return fail(err);
  }
}

function sameSet(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((x) => b.includes(x));
}
