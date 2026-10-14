import { randomUUID } from "node:crypto";
import { DuplicateContactError, type RetentionStore } from "./store";
import type { OutreachCreate, RetentionContact, RetentionContactUpdate, RetentionLanguage, RetentionOutreach } from "./types";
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
    const entry: RetentionOutreach = { ...data, id: randomUUID(), workspaceId, channel: "whatsapp-link", createdAt: new Date().toISOString() };
    this.outreach.push(entry);
    return entry;
  }
}
