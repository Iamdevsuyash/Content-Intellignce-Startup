import { normalizePhone } from "@/lib/retention/phone";
import type { ConsentStatus, WaContactInput } from "./types";

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string };

const MAX_TAGS = 10;
const MAX_META_KEYS = 20;

export function normalizeTag(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
}

/** Checks one contact as typed or imported. `consentStatus` defaults to "unknown": consent is never assumed. */
export function validateContactInput(raw: Partial<Record<keyof WaContactInput, unknown>>, now = new Date()): Validated<Required<WaContactInput>> {
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) return { ok: false, error: "Name is required." };
  if (name.length > 120) return { ok: false, error: "Name is too long (120 characters max)." };
  const phone = typeof raw.phone === "string" ? normalizePhone(raw.phone) : null;
  if (!phone) return { ok: false, error: "Enter a valid WhatsApp number with country code." };

  const source = (typeof raw.source === "string" ? raw.source.trim() : "") || "manual";
  if (source.length > 60) return { ok: false, error: "Source is too long (60 characters max)." };

  const tags = [...new Set((Array.isArray(raw.tags) ? raw.tags : []).filter((t): t is string => typeof t === "string").map(normalizeTag).filter(Boolean))];
  if (tags.length > MAX_TAGS) return { ok: false, error: `At most ${MAX_TAGS} tags.` };

  const metadata: Record<string, string> = {};
  const entries = raw.metadata && typeof raw.metadata === "object" ? Object.entries(raw.metadata as Record<string, unknown>) : [];
  if (entries.length > MAX_META_KEYS) return { ok: false, error: `At most ${MAX_META_KEYS} custom fields.` };
  for (const [k, v] of entries) {
    const key = k.trim();
    if (!/^[A-Za-z][A-Za-z0-9_ -]{0,39}$/.test(key)) return { ok: false, error: `Custom field name "${k}" is not valid.` };
    if (typeof v !== "string") return { ok: false, error: `Custom field "${key}" must be text.` };
    if (v.length > 200) return { ok: false, error: `Custom field "${key}" is too long (200 characters max).` };
    metadata[key] = v.trim();
  }

  const consent = raw.consentStatus;
  if (consent !== undefined && consent !== "opted_in" && consent !== "unknown" && consent !== "opted_out") return { ok: false, error: "Consent must be opted_in, unknown or opted_out." };
  const consentStatus: ConsentStatus = consent ?? "unknown";
  const consentSource = typeof raw.consentSource === "string" ? raw.consentSource.trim().slice(0, 120) : "";
  if (consentStatus === "opted_in" && !consentSource) return { ok: false, error: "Say where the consent came from (for example: signup form, in-store)." };

  let consentAt: string | null = null;
  if (consentStatus === "opted_in") {
    const given = typeof raw.consentAt === "string" && raw.consentAt ? new Date(raw.consentAt) : now;
    if (Number.isNaN(given.getTime())) return { ok: false, error: "Consent date is not valid." };
    if (given.getTime() > now.getTime() + 5 * 60_000) return { ok: false, error: "Consent date cannot be in the future." };
    consentAt = given.toISOString();
  }

  return { ok: true, value: { name, phone, source, tags, metadata, consentStatus, consentAt, consentSource } };
}

export function validateTitle(raw: unknown): Validated<string> {
  const title = typeof raw === "string" ? raw.trim() : "";
  if (!title) return { ok: false, error: "Give the campaign a title." };
  if (title.length > 120) return { ok: false, error: "Title is too long (120 characters max)." };
  return { ok: true, value: title };
}
