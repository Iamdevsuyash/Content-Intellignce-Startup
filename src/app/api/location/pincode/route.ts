import { ApiError, fail, ok } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { getSessionMode } from "@/lib/demo/mode";
import { resolvePincode } from "@/lib/trend-intel/location";
import { isPincode } from "@/lib/trend-intel/pincode";

export const dynamic = "force-dynamic";

/**
 * PIN → state, district, city, coordinates, nearby locality names and default customer languages.
 * Used by onboarding before a workspace exists, so it needs a signed-in user (or demo mode), not a workspace.
 */
export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user && (await getSessionMode()) !== "demo") throw new ApiError("Unauthorized: Authentication required", 401);
    const pin = new URL(req.url).searchParams.get("pin")?.trim() ?? "";
    if (!isPincode(pin)) throw new ApiError("Enter a 6-digit PIN code", 400);
    const res = await resolvePincode(pin, AbortSignal.timeout(10_000));
    if (!res.lookup) throw new ApiError("We could not place that PIN code. Enter your city instead.", 404);
    return ok(res);
  } catch (err) {
    return fail(err);
  }
}
