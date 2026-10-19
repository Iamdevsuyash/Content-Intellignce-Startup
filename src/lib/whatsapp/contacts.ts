import { CampaignError } from "./campaigns";
import { parseContactsCsv } from "./import";
import type { ContactImportOutcome, ContactPatch, WaStore } from "./store";
import type { ConsentStatus, WaContact } from "./types";
import { validateContactInput } from "./validate";

export interface ContactBody {
  name?: string;
  phone?: string;
  source?: string;
  tags?: string[];
  metadata?: Record<string, string>;
  consentStatus?: ConsentStatus;
  consentSource?: string;
  consentAt?: string | null;
}

interface Who {
  store: WaStore;
  workspaceId: string;
  actorId: string | null;
}

export async function addContact({ store, workspaceId, actorId }: Who, body: ContactBody, now = new Date()): Promise<WaContact> {
  const result = validateContactInput(body, now);
  if (!result.ok) throw new CampaignError(result.error);
  const contact = await store.createContact(workspaceId, result.value);
  await store.appendAudit(workspaceId, { actorId, action: "contact.create", entityType: "contact", entityId: contact.id, detail: { consent: contact.consentStatus, source: contact.source } });
  return contact;
}

/**
 * Edits a contact; only the fields sent change. Sending a different `consentStatus` is a deliberate act and is
 * audited: "opted_out" stops all messages; "opted_in" records fresh consent (it needs `consentSource`) and lifts an opt-out.
 */
export async function editContact({ store, workspaceId, actorId }: Who, id: string, body: ContactBody, now = new Date()): Promise<WaContact> {
  const current = await store.getContact(workspaceId, id);
  if (!current) throw new CampaignError("Contact not found", 404);
  const changesConsent = body.consentStatus !== undefined && body.consentStatus !== current.consentStatus;
  const result = validateContactInput(
    {
      name: body.name ?? current.name,
      phone: body.phone ?? current.phone,
      source: body.source ?? current.source,
      tags: body.tags ?? current.tags,
      metadata: body.metadata ?? current.metadata,
      ...(changesConsent ? { consentStatus: body.consentStatus, consentSource: body.consentSource, consentAt: body.consentAt } : {}),
    },
    now,
  );
  if (!result.ok) throw new CampaignError(result.error);
  const v = result.value;
  const patch: ContactPatch = { name: v.name, phone: v.phone, source: v.source, tags: v.tags, metadata: v.metadata };
  if (changesConsent) Object.assign(patch, { consentStatus: v.consentStatus, consentSource: v.consentSource, consentAt: v.consentAt });
  const updated = await store.updateContact(workspaceId, id, patch);
  if (!updated) throw new CampaignError("Contact not found", 404);
  if (changesConsent) await store.appendAudit(workspaceId, { actorId, action: `contact.consent.${v.consentStatus}`, entityType: "contact", entityId: id, detail: { from: current.consentStatus, source: v.consentSource } });
  return updated;
}

export async function removeContact({ store, workspaceId, actorId }: Who, id: string): Promise<void> {
  if (!(await store.getContact(workspaceId, id))) throw new CampaignError("Contact not found", 404);
  await store.deleteContact(workspaceId, id);
  await store.appendAudit(workspaceId, { actorId, action: "contact.delete", entityType: "contact", entityId: id });
}

export interface ImportReport extends ContactImportOutcome {
  ready: number;
  optedIn: number;
  duplicatesInFile: number;
  errors: { line: number; message: string }[];
}

/** Imports CSV text (or only checks it with `dryRun`). Bad rows are reported by line and skipped; see parseContactsCsv for consent rules. */
export async function importContacts({ store, workspaceId, actorId }: Who, csv: string, dryRun = false, now = new Date()): Promise<ImportReport> {
  const parsed = parseContactsCsv(csv, now);
  if (parsed.valid.length === 0 && parsed.errors.length > 0 && parsed.errors.every((e) => e.line === 1)) throw new CampaignError(parsed.errors[0].error);
  const errors = parsed.errors.map((e) => ({ line: e.line, message: e.error }));
  const optedIn = parsed.valid.filter((v) => v.consentStatus === "opted_in").length;
  const base = { ready: parsed.valid.length, optedIn, duplicatesInFile: parsed.duplicatesInFile, errors };
  if (dryRun) return { ...base, created: 0, updated: 0, keptOptedOut: 0 };
  const outcome = await store.upsertContacts(workspaceId, parsed.valid);
  await store.appendAudit(workspaceId, { actorId, action: "contacts.import", entityType: "contact", detail: { ...outcome, rows: parsed.valid.length, optedIn, rejectedRows: errors.length } });
  return { ...base, ...outcome };
}
