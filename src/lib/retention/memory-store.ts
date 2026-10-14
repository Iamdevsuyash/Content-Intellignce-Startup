import { randomUUID } from "node:crypto";
import { advanceStatus } from "./status";
import { DuplicateContactError, type RetentionStore } from "./store";
import type { OutreachCreate, OutreachStatus, OutreachUpdate, RetentionContact, RetentionContactUpdate, RetentionLanguage, RetentionOutreach } from "./types";
import type { ValidInput } from "./validate";

/** In-process store for the demo workspace and for running without a database. Data is lost on restart. */
export class MemoryRetentionStore implements RetentionStore {
  private contacts = new Map<string, RetentionContact>();
  private outreach: RetentionOutreach[] = [];

  async listContacts(workspaceId: string) {
    return [...this.contacts.values()].filter((c) => c.workspaceId === workspaceId).sort((a, b) => a.name.localeCompare(b.name));
  }

  async getContact(workspaceId: string, id: string) {
    const c = this.contacts.get(id);
    return c && c.workspaceId === workspaceId ? c : null;
  }

  private byPhone(workspaceId: string, phone: string) {
    return [...this.contacts.values()].find((c) => c.workspaceId === workspaceId && c.phone === phone);
  }

  async createContact(workspaceId: string, input: ValidInput, defaultLanguage: RetentionLanguage) {
    if (this.byPhone(workspaceId, input.phone)) throw new DuplicateContactError();
    const now = new Date().toISOString();
    const contact: RetentionContact = {
      ...input,
      language: input.language ?? defaultLanguage,
      id: randomUUID(),
      workspaceId,
      optedOutAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.contacts.set(contact.id, contact);
    return contact;
  }

  async updateContact(workspaceId: string, id: string, patch: RetentionContactUpdate) {
    const current = await this.getContact(workspaceId, id);
    if (!current) return null;
    const { optedOut, ...fields } = patch;
    if (fields.phone && fields.phone !== current.phone && this.byPhone(workspaceId, fields.phone)) throw new DuplicateContactError();
    const next: RetentionContact = { ...current, updatedAt: new Date().toISOString() };
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) (next as unknown as Record<string, unknown>)[key] = value;
    }
    if (optedOut === true && !current.optedOutAt) next.optedOutAt = new Date().toISOString();
    if (optedOut === false) next.optedOutAt = null;
    this.contacts.set(id, next);
    return next;
  }

  async deleteContact(workspaceId: string, id: string) {
    if (await this.getContact(workspaceId, id)) {
      this.contacts.delete(id);
      this.outreach = this.outreach.filter((o) => o.contactId !== id);
    }
  }

  async upsertContacts(workspaceId: string, inputs: ValidInput[], defaultLanguage: RetentionLanguage) {
    let created = 0;
    let updated = 0;
    for (const input of inputs) {
      const existing = this.byPhone(workspaceId, input.phone);
      if (!existing) {
        await this.createContact(workspaceId, input, defaultLanguage);
        created++;
        continue;
      }
      // A file only overwrites what it actually carries; blank cells keep the stored value.
      const patch: RetentionContactUpdate = { name: input.name };
      if (input.language) patch.language = input.language;
      if (input.treatment) patch.treatment = input.treatment;
      if (input.lastVisitOn) patch.lastVisitOn = input.lastVisitOn;
      if (input.followUpOn) patch.followUpOn = input.followUpOn;
      if (input.appointmentAt) patch.appointmentAt = input.appointmentAt;
      if (input.recallAfterDays) patch.recallAfterDays = input.recallAfterDays;
      if (input.consent === "confirmed") patch.consent = "confirmed";
      if (input.notes) patch.notes = input.notes;
      await this.updateContact(workspaceId, existing.id, patch);
      updated++;
    }
    return { created, updated };
  }

  async listOutreach(workspaceId: string, since: Date) {
    return this.outreach.filter((o) => o.workspaceId === workspaceId && Date.parse(o.createdAt) >= since.getTime());
  }

  async recordOutreach(workspaceId: string, data: OutreachCreate) {
    if (!(await this.getContact(workspaceId, data.contactId))) return null;
    const now = new Date().toISOString();
    const entry: RetentionOutreach = {
      id: randomUUID(),
      workspaceId,
      contactId: data.contactId,
      kind: data.kind,
      channel: data.channel ?? "whatsapp-link",
      status: data.status ?? "opened",
      provider: data.provider ?? null,
      providerMessageId: null,
      error: data.error ?? null,
      language: data.language,
      message: data.message,
      createdAt: now,
      updatedAt: now,
    };
    this.outreach.push(entry);
    return entry;
  }

  async updateOutreach(workspaceId: string, id: string, patch: OutreachUpdate) {
    const index = this.outreach.findIndex((o) => o.id === id && o.workspaceId === workspaceId);
    if (index === -1) return null;
    const next: RetentionOutreach = { ...this.outreach[index], updatedAt: new Date().toISOString() };
    if (patch.status !== undefined) next.status = patch.status;
    if (patch.providerMessageId !== undefined) next.providerMessageId = patch.providerMessageId;
    if (patch.error !== undefined) next.error = patch.error;
    this.outreach[index] = next;
    return next;
  }

  async applyDeliveryStatus(providerMessageId: string, status: OutreachStatus, error?: string | null) {
    const index = this.outreach.findIndex((o) => o.providerMessageId === providerMessageId);
    if (index === -1) return null;
    const advanced = advanceStatus(this.outreach[index].status, status);
    if (!advanced) return null;
    const next: RetentionOutreach = { ...this.outreach[index], status: advanced, error: advanced === "failed" ? (error ?? "Delivery failed") : this.outreach[index].error, updatedAt: new Date().toISOString() };
    this.outreach[index] = next;
    return next;
  }

  async optOutByPhone(phone: string) {
    let changed = 0;
    for (const c of this.contacts.values()) {
      if (c.phone !== phone || c.optedOutAt) continue;
      this.contacts.set(c.id, { ...c, optedOutAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      changed++;
    }
    return changed;
  }
}
