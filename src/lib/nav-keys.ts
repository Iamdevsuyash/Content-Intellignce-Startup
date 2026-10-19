import type { MessageKey } from "@/lib/i18n";

/** Translation key of a nav item: `nav.<key>` for its label and `nav.desc<Key>` for its description. */
export type NavKey = "dashboard" | "analytics" | "ideas" | "trends" | "predict" | "competitors" | "calendar" | "generator" | "strategist" | "retention" | "whatsapp" | "assets" | "settings" | "editor" | "coworker" | "customers" | "appointments" | "stock";

/** The message keys for a nav item's label and description. */
export function navMessageKeys(key: NavKey): { label: MessageKey; description: MessageKey } {
  return { label: `nav.${key}` as MessageKey, description: `nav.desc${key.charAt(0).toUpperCase()}${key.slice(1)}` as MessageKey };
}
