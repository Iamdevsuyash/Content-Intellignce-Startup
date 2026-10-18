import { mergeConsent } from "./consent";
import type { ContactPatch } from "./store";
import type { WaContact, WaContactInput } from "./types";

/**
 * How a person's edit changes a contact. Changing the consent status is deliberate: opting out stamps
 * `optedOutAt`; opting back in (the owner recording fresh consent) clears it and stamps the consent time.
 * Shared by every store so memory and PostgreSQL cannot drift apart.
 */
export function applyContactPatch(c: WaContact, patch: ContactPatch, nowIso: string): WaContact {
  const next: WaContact = { ...c, tags: [...c.tags], metadata: { ...c.metadata } };
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.phone !== undefined) next.phone = patch.phone;
  if (patch.source !== undefined) next.source = patch.source;
  if (patch.tags !== undefined) next.tags = [...patch.tags];
  if (patch.metadata !== undefined) next.metadata = { ...patch.metadata };
  if (patch.consentStatus !== undefined && patch.consentStatus !== c.consentStatus) {
    next.consentStatus = patch.consentStatus;
    next.optedOutAt = patch.consentStatus === "opted_out" ? nowIso : null;
    next.consentAt = patch.consentStatus === "opted_in" ? (patch.consentAt ?? nowIso) : null;
    next.consentSource = patch.consentSource ?? (patch.consentStatus === "opted_in" ? c.consentSource : "");
  } else if (patch.consentStatus === "opted_in") {
    if (patch.consentAt !== undefined) next.consentAt = patch.consentAt;
    if (patch.consentSource !== undefined) next.consentSource = patch.consentSource;
  }
  next.updatedAt = nowIso;
  return next;
}

/** How a file row updates an existing contact: details merge, consent goes through mergeConsent (never clears an opt-out). */
export function applyImportRow(existing: WaContact, input: Required<WaContactInput>, nowIso: string): WaContact {
  const next: WaContact = { ...existing, tags: [...new Set([...existing.tags, ...input.tags])], metadata: { ...existing.metadata, ...input.metadata } };
  next.name = input.name;
  next.source = input.source || existing.source;
  const merged = mergeConsent(existing.consentStatus, input.consentStatus);
  if (merged !== existing.consentStatus) {
    next.consentStatus = merged;
    if (merged === "opted_in") {
      next.consentAt = input.consentAt ?? nowIso;
      next.consentSource = input.consentSource;
    } else if (merged === "opted_out") {
      next.optedOutAt = nowIso;
      next.consentAt = null;
    }
  }
  next.updatedAt = nowIso;
  return next;
}
