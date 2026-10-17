import "server-only";
import type { LocationValue } from "@/components/location/location-picker";
import type { Workspace } from "@/lib/types";
import { getTrendStore } from "./store";
import type { WorkspaceLocation, WorkspaceLocationInput } from "./types";
import { locationFromFreeText } from "./workspace-location";

type Shape = Pick<WorkspaceLocation, "pincode" | "stateCode" | "city" | "district" | "locality" | "customerLanguages" | "serviceRadiusKm" | "lat" | "lng">;

const toValue = (l: Shape | WorkspaceLocationInput): Partial<LocationValue> => ({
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

/** Starting values for the location form: the stored area, or a guess from the free-text location. */
export async function initialLocationFor(workspace: Pick<Workspace, "id" | "location">): Promise<{ value?: Partial<LocationValue>; confirmed: boolean }> {
  const stored = await (await getTrendStore()).getPrimaryLocation(workspace.id).catch(() => null);
  if (stored) return { value: toValue(stored), confirmed: Boolean(stored.confirmedAt) };
  const draft = locationFromFreeText(workspace.location);
  return { value: draft ? toValue(draft) : undefined, confirmed: false };
}
