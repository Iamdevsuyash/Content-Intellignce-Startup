import "server-only";
import { cookies } from "next/headers";
import type { Industry } from "@/lib/types";
import { getVertical } from "@/lib/verticals";
import { isThemeMode, THEME_COOKIE, type ThemeMode } from "./brand-theme";

/** Light or dark for this request: the owner's choice (cookie), else the default for their kind of business. */
export async function getThemeMode(industry: Industry): Promise<ThemeMode> {
  const saved = (await cookies()).get(THEME_COOKIE)?.value;
  return isThemeMode(saved) ? saved : getVertical(industry).defaultTheme;
}
