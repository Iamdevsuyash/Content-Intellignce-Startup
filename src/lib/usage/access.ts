import "server-only";
import { getCurrentUser } from "@/lib/auth/session";
import type { User } from "@/lib/types";
import { isUsageAdmin } from "./admins";

/** The signed-in usage admin (see `admins.ts`), or null. Callers answer 404 so the report's existence is not revealed. */
export async function getUsageAdmin(): Promise<User | null> {
  const user = await getCurrentUser();
  return isUsageAdmin(user) ? user : null;
}
