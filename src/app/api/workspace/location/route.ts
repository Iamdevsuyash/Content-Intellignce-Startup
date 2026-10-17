import { z } from "zod";
import { ApiError, fail, ok, parseBody, resolveWorkspaceFromRequest } from "@/lib/api";
import { getRepository } from "@/lib/data";
import { getTrendStore } from "@/lib/trend-intel/store";
import { buildWorkspaceLocation, locationFromFreeText, SERVICE_RADIUS_OPTIONS } from "@/lib/trend-intel/workspace-location";

export const dynamic = "force-dynamic";

/** The workspace's service area: the confirmed one, or a draft derived from the free-text location. */
export async function GET(req: Request) {
  try {
    const { workspaceId } = await resolveWorkspaceFromRequest(req);
    const store = await getTrendStore();
    const stored = await store.getPrimaryLocation(workspaceId);
    if (stored) return ok({ location: stored, confirmed: Boolean(stored.confirmedAt) });
    const workspace = await (await getRepository()).getWorkspace(workspaceId);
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
    const saved = await (await getTrendStore()).upsertPrimaryLocation(workspaceId, input);
    await (await getRepository()).updateWorkspace(workspaceId, { location: `${saved.cityCanonical}, ${saved.stateName}` });
    return ok({ location: saved, confirmed: true });
  } catch (err) {
    return fail(err);
  }
}
