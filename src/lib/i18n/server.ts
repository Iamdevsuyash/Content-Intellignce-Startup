import "server-only";
import { cookies, headers } from "next/headers";
import { createT, LOCALE_COOKIE, resolveLocale, type Locale, type TFunction } from "./index";

/** The locale for this request: cookie, else the browser's language, else English. */
export async function getLocale(): Promise<Locale> {
  const [jar, h] = await Promise.all([cookies(), headers()]);
  return resolveLocale(jar.get(LOCALE_COOKIE)?.value, h.get("accept-language"));
}

export async function getT(): Promise<{ t: TFunction; locale: Locale }> {
  const locale = await getLocale();
  return { t: createT(locale), locale };
}
