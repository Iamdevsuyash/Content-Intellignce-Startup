import type { VariableSpec, WaContact } from "./types";

/** The highest `{{n}}` in the text (0 when there are none). Meta numbers placeholders 1..n without gaps. */
export function countPlaceholders(text: string): number {
  let max = 0;
  for (const m of text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) max = Math.max(max, Number(m[1]));
  return max;
}

/** Meta rejects parameter values with newlines, tabs or four or more consecutive spaces; this keeps them valid. */
export function sanitizeParameter(value: string): string {
  return value.replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 1024);
}

export function renderTemplate(text: string, values: readonly string[]): string {
  return text.replace(/\{\{\s*(\d+)\s*\}\}/g, (whole, n: string) => values[Number(n) - 1] ?? whole);
}

export type ResolvedVariables = { ok: true; values: string[] } | { ok: false; missingIndex: number };

/** The value of each placeholder for one contact, or the first one that has nothing to fill it with. */
export function resolveVariables(specs: readonly VariableSpec[], contact: Pick<WaContact, "name" | "phone" | "metadata">): ResolvedVariables {
  const values: string[] = [];
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    let raw: string | undefined;
    switch (spec.source) {
      case "contact.name":
        raw = contact.name;
        break;
      case "contact.firstName":
        raw = contact.name.trim().split(/\s+/)[0];
        break;
      case "contact.phone":
        raw = contact.phone;
        break;
      case "contact.meta":
        raw = contact.metadata[spec.value];
        break;
      case "literal":
        raw = spec.value;
        break;
    }
    const value = sanitizeParameter(raw?.trim() ? raw : (spec.fallback ?? ""));
    if (!value) return { ok: false, missingIndex: i + 1 };
    values.push(value);
  }
  return { ok: true, values };
}

/** Checks that a campaign's variable specs match its template's placeholders. Returns an error text or null. */
export function checkVariableSpecs(specs: readonly VariableSpec[], bodyVariables: number): string | null {
  if (specs.length !== bodyVariables) return `This template has ${bodyVariables} variable${bodyVariables === 1 ? "" : "s"}; ${specs.length} given.`;
  for (const [i, s] of specs.entries()) {
    if ((s.source === "literal" || s.source === "contact.meta") && !s.value.trim()) return `Variable {{${i + 1}}} needs a value.`;
  }
  return null;
}

/** A header image/video must be a public https URL Meta can fetch. Returns an error text or null. */
export function validateMediaUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return "Media must be a full URL.";
  }
  if (url.protocol !== "https:") return "Media must be an https:// URL that Meta can fetch.";
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || /^(127\.|10\.|192\.168\.|169\.254\.)/.test(host)) return "Media must be publicly reachable.";
  return null;
}
