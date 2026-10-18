import "server-only";
import type { LocationValue } from "@/components/location/location-picker";
import { getRepository } from "@/lib/data";
import type { Workspace, WorkspaceLocationInput } from "@/lib/types";
import { locationFromFreeText } from "./workspace-location";

const toValue = (l: WorkspaceLocationInput): Partial<LocationValue> => ({
  pincode: l.pincode ?? "",
  stateCode: l.stateCode,
  city: l.city,
  district: l.district ?? "",
  locality: l.locality ?? "",
  languages: l.customerLanguages,
  serviceRadiusKm: l.serviceRadiusKm,
  lat: l.lat,
  lng: l.lng,
});

/**
 * Starting values for the location form: the stored area, or a guess from the free-text location.
 * `guessedFrom` says what an unconfirmed area was placed from, so the form can tell the owner.
 */
export async function initialLocationFor(workspace: Pick<Workspace, "id" | "location">): Promise<{ value?: Partial<LocationValue>; confirmed: boolean; guessedFrom: "pincode" | "city" }> {
  const stored = await (await getRepository()).getWorkspaceLocation(workspace.id).catch(() => null);
  if (stored) return { value: toValue(stored), confirmed: Boolean(stored.confirmedAt), guessedFrom: stored.geoSource === "pincode" ? "pincode" : "city" };
  const draft = locationFromFreeText(workspace.location);
  return { value: draft ? toValue(draft) : undefined, confirmed: false, guessedFrom: "city" };
}
