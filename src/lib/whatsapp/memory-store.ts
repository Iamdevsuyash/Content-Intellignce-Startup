import { randomUUID } from "node:crypto";
import { applyContactPatch, applyImportRow } from "./contact-rules";
import {
  DuplicateContactError,
  PhoneNumberInUseError,
  messagePreview,
  statsFrom,
  type AccountPatch,
  type AccountSave,
  type AuditInput,
  type CampaignCreate,
  type CampaignPatch,
  type ContactImportOutcome,
  type ContactPatch,
  type InboundMessageInput,
  type OutboundMessageInput,
  type RecipientCreate,
  type RecipientPatch,
  type WaStore,
} from "./store";
import type { CampaignStats, CampaignStatus, RecipientStatus, WaAccount, WaAuditEntry, WaCampaign, WaContact, WaContactInput, WaConversation, WaMessage, WaMessageStatus, WaRecipient, WaTemplate, WaTemplateSync } from "./types";

interface AccountRow extends WaAccount {
  secretEnc: string;
}

const iso = (d: Date) => d.toISOString();
const clone = <T>(v: T): T => structuredClone(v);

/** Process-local store: the demo workspace, local development without a database, and tests. Data is lost on restart. */
export class MemoryWaStore implements WaStore {
  private accounts = new Map<string, AccountRow>();
  private contacts = new Map<string, WaContact>();
  private templates = new Map<string, WaTemplate>();
  private campaigns = new Map<string, WaCampaign>();
  private recipients = new Map<string, WaRecipient>();
  private audit: WaAuditEntry[] = [];
  private conversations = new Map<string, WaConversation>();
  private messages = new Map<string, WaMessage>();

  private publicAccount(row: AccountRow): WaAccount {
    const { secretEnc: _secret, ...rest } = row;
    void _secret;
    return clone(rest);
  }

  // Account
  async getAccount(workspaceId: string) {
    const row = this.accounts.get(workspaceId);
    return row ? this.publicAccount(row) : null;
  }
  async getAccountSecret(workspaceId: string) {
    return this.accounts.get(workspaceId)?.secretEnc ?? null;
  }
  async findAccountByPhoneNumberId(phoneNumberId: string) {
    for (const row of this.accounts.values()) if (row.phoneNumberId === phoneNumberId && row.status !== "disconnected") return this.publicAccount(row);
    return null;
  }
  async saveAccount(workspaceId: string, input: AccountSave) {
    for (const [ws, row] of this.accounts) if (ws !== workspaceId && row.phoneNumberId === input.phoneNumberId) throw new PhoneNumberInUseError();
    const now = iso(new Date());
    const row: AccountRow = {
      id: this.accounts.get(workspaceId)?.id ?? randomUUID(),
      workspaceId,
      provider: input.provider,
      wabaId: input.wabaId,
      phoneNumberId: input.phoneNumberId,
      displayPhone: input.displayPhone,
      verifiedName: input.verifiedName,
      qualityRating: input.qualityRating,
      status: "connected",
      templatesSyncedAt: null,
      connectedAt: now,
      secretEnc: input.secretEnc,
    };
    this.accounts.set(workspaceId, row);
    return this.publicAccount(row);
  }
  async updateAccount(workspaceId: string, patch: AccountPatch) {
    const row = this.accounts.get(workspaceId);
    if (!row) return null;
    Object.assign(row, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
    return this.publicAccount(row);
  }
  async deleteAccount(workspaceId: string) {
    this.accounts.delete(workspaceId);
  }

  // Contacts
  private contactsOf(workspaceId: string) {
    return [...this.contacts.values()].filter((c) => c.workspaceId === workspaceId);
  }
  async listContacts(workspaceId: string) {
    return clone(this.contactsOf(workspaceId).sort((a, b) => a.name.localeCompare(b.name)));
  }
  async getContact(workspaceId: string, id: string) {
    const c = this.contacts.get(id);
    return c && c.workspaceId === workspaceId ? clone(c) : null;
  }
  async createContact(workspaceId: string, input: Required<WaContactInput>) {
    if (this.contactsOf(workspaceId).some((c) => c.phone === input.phone)) throw new DuplicateContactError();
    const now = iso(new Date());
    const contact: WaContact = {
      id: randomUUID(),
      workspaceId,
      name: input.name,
      phone: input.phone,
      source: input.source,
      tags: [...input.tags],
      metadata: { ...input.metadata },
      consentStatus: input.consentStatus,
      consentAt: input.consentStatus === "opted_in" ? (input.consentAt ?? now) : null,
      consentSource: input.consentSource,
      optedOutAt: input.consentStatus === "opted_out" ? now : null,
      createdAt: now,
      updatedAt: now,
    };
    this.contacts.set(contact.id, contact);
    return clone(contact);
  }
  async updateContact(workspaceId: string, id: string, patch: ContactPatch) {
    const c = this.contacts.get(id);
    if (!c || c.workspaceId !== workspaceId) return null;
    if (patch.phone && patch.phone !== c.phone && this.contactsOf(workspaceId).some((o) => o.id !== id && o.phone === patch.phone)) throw new DuplicateContactError();
    const next = applyContactPatch(c, patch, iso(new Date()));
    this.contacts.set(id, next);
    return clone(next);
  }
  async deleteContact(workspaceId: string, id: string) {
    const c = this.contacts.get(id);
    if (!c || c.workspaceId !== workspaceId) return;
    this.contacts.delete(id);
    for (const [rid, r] of this.recipients) if (r.contactId === id) this.recipients.delete(rid);
  }
  async upsertContacts(workspaceId: string, inputs: Required<WaContactInput>[]): Promise<ContactImportOutcome> {
    const out: ContactImportOutcome = { created: 0, updated: 0, keptOptedOut: 0 };
    for (const input of inputs) {
      const existing = this.contactsOf(workspaceId).find((c) => c.phone === input.phone);
      if (!existing) {
        await this.createContact(workspaceId, input);
        out.created++;
        continue;
      }
      if (existing.consentStatus === "opted_out") out.keptOptedOut++;
      this.contacts.set(existing.id, applyImportRow(existing, input, iso(new Date())));
      out.updated++;
    }
    return out;
  }
  async optOutByPhone(workspaceId: string, phone: string) {
    let changed = 0;
    const now = iso(new Date());
    for (const c of this.contactsOf(workspaceId)) {
      if (c.phone !== phone || c.optedOutAt) continue;
      c.consentStatus = "opted_out";
      c.optedOutAt = now;
      c.consentAt = null;
      c.updatedAt = now;
      changed++;
    }
    return changed;
  }

  // Templates
  async listTemplates(workspaceId: string) {
    return clone([...this.templates.values()].filter((t) => t.workspaceId === workspaceId).sort((a, b) => a.name.localeCompare(b.name)));
  }
  async getTemplate(workspaceId: string, id: string) {
    const t = this.templates.get(id);
    return t && t.workspaceId === workspaceId ? clone(t) : null;
  }
  async syncTemplates(workspaceId: string, syncs: WaTemplateSync[]) {
    const now = iso(new Date());
    const seen = new Set<string>();
    const existing = [...this.templates.values()].filter((t) => t.workspaceId === workspaceId);
    for (const s of syncs) {
      const key = `${s.name}\u0000${s.language}`;
      seen.add(key);
      const row = existing.find((t) => t.name === s.name && t.language === s.language);
      if (row) Object.assign(row, s, { syncedAt: now });
      else {
        const t: WaTemplate = { id: randomUUID(), workspaceId, ...s, syncedAt: now };
        this.templates.set(t.id, t);
      }
    }
    for (const t of existing) if (!seen.has(`${t.name}\u0000${t.language}`)) Object.assign(t, { status: "DELETED", syncedAt: now });
    return this.listTemplates(workspaceId);
  }

  // Campaigns
  async listCampaigns(workspaceId: string) {
    return clone([...this.campaigns.values()].filter((c) => c.workspaceId === workspaceId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }
  async getCampaign(workspaceId: string, id: string) {
    const c = this.campaigns.get(id);
    return c && c.workspaceId === workspaceId ? clone(c) : null;
  }
  async createCampaign(workspaceId: string, input: CampaignCreate) {
    const now = iso(new Date());
    const c: WaCampaign = {
      id: randomUUID(),
      workspaceId,
      title: input.title,
      templateId: input.templateId,
      variables: clone(input.variables),
      mediaUrl: input.mediaUrl,
      audience: clone(input.audience),
      status: "draft",
      scheduledFor: input.scheduledFor,
      launchedAt: null,
      completedAt: null,
      estimatedCost: null,
      costCurrency: null,
      createdById: input.createdById,
      createdAt: now,
      updatedAt: now,
    };
    this.campaigns.set(c.id, c);
    return clone(c);
  }
  private applyCampaignPatch(c: WaCampaign, patch: CampaignPatch) {
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) (c as unknown as Record<string, unknown>)[k] = clone(v);
    c.updatedAt = iso(new Date());
  }
  async updateCampaign(workspaceId: string, id: string, patch: CampaignPatch) {
    const c = this.campaigns.get(id);
    if (!c || c.workspaceId !== workspaceId) return null;
    this.applyCampaignPatch(c, patch);
    return clone(c);
  }
  async transitionCampaign(workspaceId: string, id: string, from: CampaignStatus[], patch: CampaignPatch) {
    const c = this.campaigns.get(id);
    if (!c || c.workspaceId !== workspaceId || !from.includes(c.status)) return null;
    this.applyCampaignPatch(c, patch);
    return clone(c);
  }
  async deleteCampaign(workspaceId: string, id: string) {
    const c = this.campaigns.get(id);
    if (!c || c.workspaceId !== workspaceId) return;
    this.campaigns.delete(id);
    for (const [rid, r] of this.recipients) if (r.campaignId === id) this.recipients.delete(rid);
  }
  async listDueScheduledCampaigns(now: Date) {
    return clone([...this.campaigns.values()].filter((c) => c.status === "scheduled" && c.scheduledFor !== null && new Date(c.scheduledFor) <= now));
  }

  // Recipients
  private recipientsOf(workspaceId: string, campaignId: string) {
    return [...this.recipients.values()].filter((r) => r.workspaceId === workspaceId && r.campaignId === campaignId);
  }
  async enqueueRecipients(workspaceId: string, campaignId: string, rows: RecipientCreate[]) {
    const campaign = this.campaigns.get(campaignId);
    if (!campaign || campaign.workspaceId !== workspaceId) return 0;
    const have = new Set(this.recipientsOf(workspaceId, campaignId).map((r) => r.contactId));
    const now = iso(new Date());
    let created = 0;
    for (const row of rows) {
      const contact = this.contacts.get(row.contactId);
      if (!contact || contact.workspaceId !== workspaceId || have.has(row.contactId)) continue;
      have.add(row.contactId);
      const r: WaRecipient = {
        id: randomUUID(),
        workspaceId,
        campaignId,
        contactId: row.contactId,
        phone: row.phone,
        status: row.status,
        attempts: 0,
        nextAttemptAt: now,
        providerMessageId: null,
        providerResponse: null,
        errorCode: row.errorCode ?? null,
        error: row.error ?? null,
        outcomeUnknown: false,
        billable: null,
        pricingCategory: null,
        submittedAt: null,
        sentAt: null,
        deliveredAt: null,
        readAt: null,
        failedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      this.recipients.set(r.id, r);
      created++;
    }
    return created;
  }
  async listRecipients(workspaceId: string, campaignId: string, filter: { status?: RecipientStatus; limit?: number; offset?: number } = {}) {
    let rows = this.recipientsOf(workspaceId, campaignId).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    if (filter.status) rows = rows.filter((r) => r.status === filter.status);
    const offset = filter.offset ?? 0;
    return clone(rows.slice(offset, filter.limit === undefined ? undefined : offset + filter.limit));
  }
  async getCampaignStats(workspaceId: string, campaignId: string): Promise<CampaignStats> {
    return statsFrom(this.recipientsOf(workspaceId, campaignId));
  }
  async countPendingRecipients(workspaceId: string, campaignId: string) {
    return this.recipientsOf(workspaceId, campaignId).filter((r) => r.status === "queued" || r.status === "sending").length;
  }
  async claimDueRecipients(limit: number, now: Date, workspaceId?: string) {
    const claimed: WaRecipient[] = [];
    const due = [...this.recipients.values()]
      .filter((r) => r.status === "queued" && new Date(r.nextAttemptAt) <= now && (!workspaceId || r.workspaceId === workspaceId))
      .filter((r) => {
        const c = this.campaigns.get(r.campaignId);
        return c && (c.status === "queued" || c.status === "sending");
      })
      .sort((a, b) => a.nextAttemptAt.localeCompare(b.nextAttemptAt) || a.id.localeCompare(b.id));
    for (const r of due) {
      if (claimed.length >= limit) break;
      // Synchronous check-and-set: in a single process nothing can interleave here.
      if (r.status !== "queued") continue;
      r.status = "sending";
      r.attempts += 1;
      r.updatedAt = iso(now);
      claimed.push(clone(r));
    }
    return claimed;
  }
  async updateRecipient(workspaceId: string, id: string, patch: RecipientPatch, ifStatus?: RecipientStatus) {
    const r = this.recipients.get(id);
    if (!r || r.workspaceId !== workspaceId) return null;
    if (ifStatus !== undefined && r.status !== ifStatus) return null;
    for (const [k, v] of Object.entries(patch)) if (v !== undefined) (r as unknown as Record<string, unknown>)[k] = clone(v);
    r.updatedAt = iso(new Date());
    return clone(r);
  }
  async findRecipientByMessageId(workspaceId: string, providerMessageId: string) {
    const r = [...this.recipients.values()].find((x) => x.workspaceId === workspaceId && x.providerMessageId === providerMessageId);
    return r ? clone(r) : null;
  }
  async recoverStaleSending(olderThan: Date) {
    let n = 0;
    const now = iso(new Date());
    for (const r of this.recipients.values()) {
      if (r.status !== "sending" || new Date(r.updatedAt) >= olderThan) continue;
      r.status = "failed";
      r.outcomeUnknown = true;
      r.error = "Sending was interrupted; the message may or may not have been sent, so it was not retried.";
      r.failedAt = now;
      r.updatedAt = now;
      n++;
    }
    return n;
  }
  async skipQueuedRecipients(workspaceId: string, campaignId: string, reason: string) {
    let n = 0;
    const now = iso(new Date());
    for (const r of this.recipientsOf(workspaceId, campaignId)) {
      if (r.status !== "queued") continue;
      r.status = "skipped";
      r.error = reason;
      r.updatedAt = now;
      n++;
    }
    return n;
  }

  // Audit
  // Inbox
  async recordInboundMessage(workspaceId: string, input: InboundMessageInput) {
    if (input.providerMessageId && [...this.messages.values()].some((m) => m.providerMessageId === input.providerMessageId)) return null;
    let conv = [...this.conversations.values()].find((c) => c.workspaceId === workspaceId && c.phone === input.phone);
    if (!conv) {
      conv = { id: randomUUID(), workspaceId, phone: input.phone, profileName: "", lastMessageAt: input.at, lastMessagePreview: "", lastDirection: "in", lastInboundAt: null, unreadCount: 0, createdAt: iso(new Date()) };
      this.conversations.set(conv.id, conv);
    }
    const message: WaMessage = { id: randomUUID(), workspaceId, conversationId: conv.id, direction: "in", type: input.type, body: input.body, providerMessageId: input.providerMessageId, status: "received", error: null, sentById: null, createdAt: input.at };
    this.messages.set(message.id, message);
    if (input.profileName) conv.profileName = input.profileName;
    conv.unreadCount++;
    if (!conv.lastInboundAt || input.at > conv.lastInboundAt) conv.lastInboundAt = input.at;
    if (input.at >= conv.lastMessageAt) Object.assign(conv, { lastMessageAt: input.at, lastMessagePreview: messagePreview(input.type, input.body), lastDirection: "in" });
    return { conversation: clone(conv), message: clone(message) };
  }
  async recordOutboundMessage(workspaceId: string, conversationId: string, input: OutboundMessageInput) {
    const conv = this.conversations.get(conversationId);
    if (!conv || conv.workspaceId !== workspaceId) return null;
    const message: WaMessage = { id: randomUUID(), workspaceId, conversationId, direction: "out", type: "text", body: input.body, providerMessageId: input.providerMessageId, status: input.status, error: input.error, sentById: input.sentById, createdAt: input.at };
    this.messages.set(message.id, message);
    Object.assign(conv, { lastMessageAt: input.at, lastMessagePreview: messagePreview("text", input.body), lastDirection: "out" });
    return clone(message);
  }
  async listConversations(workspaceId: string, limit = 100) {
    return clone([...this.conversations.values()].filter((c) => c.workspaceId === workspaceId).sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt)).slice(0, limit));
  }
  async getConversation(workspaceId: string, id: string) {
    const c = this.conversations.get(id);
    return c && c.workspaceId === workspaceId ? clone(c) : null;
  }
  async listMessages(workspaceId: string, conversationId: string, limit = 200) {
    const rows = [...this.messages.values()].filter((m) => m.workspaceId === workspaceId && m.conversationId === conversationId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return clone(rows.slice(-limit));
  }
  async markConversationRead(workspaceId: string, id: string) {
    const c = this.conversations.get(id);
    if (c && c.workspaceId === workspaceId) c.unreadCount = 0;
  }
  async findMessageByProviderId(workspaceId: string, providerMessageId: string) {
    const m = [...this.messages.values()].find((x) => x.workspaceId === workspaceId && x.providerMessageId === providerMessageId);
    return m ? clone(m) : null;
  }
  async updateMessageStatus(workspaceId: string, id: string, patch: { status: WaMessageStatus; error?: string | null }, ifStatus: WaMessageStatus) {
    const m = this.messages.get(id);
    if (!m || m.workspaceId !== workspaceId || m.status !== ifStatus) return null;
    m.status = patch.status;
    if (patch.error !== undefined) m.error = patch.error;
    return clone(m);
  }

  async appendAudit(workspaceId: string, entry: AuditInput) {
    this.audit.push({ id: randomUUID(), workspaceId, actorId: entry.actorId, action: entry.action, entityType: entry.entityType, entityId: entry.entityId ?? null, detail: clone(entry.detail ?? {}), createdAt: iso(new Date()) });
  }
  async listAudit(workspaceId: string, limit = 100) {
    return clone(this.audit.filter((a) => a.workspaceId === workspaceId).reverse().slice(0, limit));
  }
}
