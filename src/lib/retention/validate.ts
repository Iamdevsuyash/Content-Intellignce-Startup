import { normalizePhone } from "./phone";
import { isIsoDate } from "./dates";
import { RETENTION_LANGUAGES, type RetentionContactInput, type RetentionLanguage } from "./types";

export interface ValidInput extends Required<Omit<RetentionContactInput, "language">> {
  language: RetentionLanguage | undefined;
}

export type ValidationResult = { ok: true; value: ValidInput } | { ok: false; error: string };

/** Loosely-typed input, as it arrives from the API or a parsed CSV row. */
export type RawContactInput = Partial<Record<keyof RetentionContactInput, unknown>>;

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * Checks and normalises one contact. `language` stays undefined when not given so the caller can
 * apply the workspace default (create) or leave the stored value alone (update).
 */
export function validateContactInput(raw: RawContactInput): ValidationResult {
  const name = text(raw.name, 80);
  if (!name) return { ok: false, error: "Name is required" };

  const phone = typeof raw.phone === "string" ? normalizePhone(raw.phone) : null;
  if (!phone) return { ok: false, error: `"${text(raw.phone, 30)}" is not a valid WhatsApp number` };

  let language: RetentionLanguage | undefined;
  if (raw.language !== undefined && raw.language !== null && raw.language !== "") {
    if (!(RETENTION_LANGUAGES as readonly unknown[]).includes(raw.language)) return { ok: false, error: `Language must be one of ${RETENTION_LANGUAGES.join(", ")}` };
    language = raw.language as RetentionLanguage;
  }

  const dates: Record<"lastVisitOn" | "followUpOn", string | null> = { lastVisitOn: null, followUpOn: null };
  for (const key of ["lastVisitOn", "followUpOn"] as const) {
    const v = raw[key];
    if (v === undefined || v === null || v === "") continue;
    if (typeof v !== "string" || !isIsoDate(v)) return { ok: false, error: `${key} must be a date like 2026-10-14` };
    dates[key] = v;
  }

  let appointmentAt: string | null = null;
  if (raw.appointmentAt !== undefined && raw.appointmentAt !== null && raw.appointmentAt !== "") {
    const t = typeof raw.appointmentAt === "string" ? Date.parse(raw.appointmentAt) : NaN;
    if (Number.isNaN(t)) return { ok: false, error: "appointmentAt must be a date and time" };
    appointmentAt = new Date(t).toISOString();
  }

  let recallAfterDays: number | null = null;
  if (raw.recallAfterDays !== undefined && raw.recallAfterDays !== null && raw.recallAfterDays !== "") {
    const n = Number(raw.recallAfterDays);
    if (!Number.isInteger(n) || n < 1 || n > 730) return { ok: false, error: "Recall days must be a whole number from 1 to 730" };
    recallAfterDays = n;
  }

  const consent = raw.consent === "confirmed" ? "confirmed" : "unknown";

  return {
    ok: true,
    value: { name, phone, language, treatment: text(raw.treatment, 80), ...dates, recallAfterDays, appointmentAt, consent, notes: text(raw.notes, 500) },
  };
}

const PATCHABLE = ["name", "phone", "language", "treatment", "lastVisitOn", "followUpOn", "appointmentAt", "recallAfterDays", "consent", "notes"] as const;

/**
 * Validates an edit against the stored contact and returns only the fields the caller sent, in
 * normalised form. Fields left out are untouched; `null` clears an optional date.
 */
export function validatePatch(current: RetentionContactInput, patch: RawContactInput): { ok: true; value: Partial<RetentionContactInput> } | { ok: false; error: string } {
  const result = validateContactInput({ ...current, ...patch });
  if (!result.ok) return result;
  const value: Record<string, unknown> = {};
  for (const key of PATCHABLE) {
    if (key in patch && patch[key] !== undefined) value[key] = (result.value as unknown as Record<string, unknown>)[key];
  }
  return { ok: true, value: value as Partial<RetentionContactInput> };
}
