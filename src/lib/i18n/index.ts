/**
 * Interface translations. English is the source: `messages/en.ts` defines every key, and
 * `messages/hi.ts` is typed against it, so a missing Hindi string fails the type check. The
 * locale lives in a cookie (no URL prefixes), chosen on the first onboarding screen and from the
 * language switcher. Content language (what posts are written in) is a separate setting.
 */
import type { UiLanguage } from "@/lib/types";
import { en, type Messages } from "./messages/en";
import { hi } from "./messages/hi";

export type Locale = UiLanguage;
export const LOCALES: Locale[] = ["en", "hi"];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "sitare-locale";

export const CATALOGS: Record<Locale, Messages> = { en, hi };

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "hi";
}

/** Locale from a cookie value, falling back to the browser's `Accept-Language` (Hindi first wins), then English. */
export function resolveLocale(cookie: string | undefined, acceptLanguage?: string | null): Locale {
  if (isLocale(cookie)) return cookie;
  const first = acceptLanguage?.split(",")[0]?.trim().toLowerCase() ?? "";
  return first === "hi" || first.startsWith("hi-") ? "hi" : DEFAULT_LOCALE;
}

type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Every translatable key, as a dotted path such as `onboarding.business.title`. */
export type MessageKey = Leaves<Messages>;
export type Vars = Record<string, string | number>;
export type TFunction = (key: MessageKey, vars?: Vars) => string;

function lookup(messages: Messages, key: string): string | undefined {
  let node: unknown = messages;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

/** Replaces `{name}` placeholders. A placeholder without a value is left as written so the gap is visible. */
export function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/** A translate function for a locale; a key missing from Hindi falls back to English, then to the key. */
export function createT(locale: Locale): TFunction {
  const messages = CATALOGS[locale];
  return (key, vars) => interpolate(lookup(messages, key) ?? lookup(en, key) ?? key, vars);
}
