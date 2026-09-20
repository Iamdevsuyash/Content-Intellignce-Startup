import "server-only";
import { cookies } from "next/headers";

export const DEMO_COOKIE = "sitare_mode";

/** Demo Mode is the default experience: no login, seeded SmileCare workspace. */
export async function getSessionMode(): Promise<"demo" | "workspace"> {
  const store = await cookies();
  return store.get(DEMO_COOKIE)?.value === "workspace" ? "workspace" : "demo";
}
