import type { Prisma, PrismaClient, WaAccount as AccountRow, WaAuditLog as AuditRow, WaCampaign as CampaignRow, WaCampaignRecipient as RecipientRow, WaContact as ContactRow, WaConversation as ConversationRow, WaMessage as MessageRow, WaTemplate as TemplateRow } from "@prisma/client";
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
import type { Audience, CampaignStats, CampaignStatus, ConsentStatus, RecipientStatus, VariableSpec, WaAccount, WaAuditEntry, WaCampaign, WaContact, WaContactInput, WaConversation, WaHeaderFormat, WaMessage, WaMessageStatus, WaMessageType, WaRecipient, WaTemplate, WaTemplateSync } from "./types";

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const date = (s: string | null | undefined) => (s ? new Date(s) : null);
const json = (v: unknown) => v as Prisma.InputJsonValue;

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";
}

function toAccount(r: AccountRow): WaAccount {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    provider: r.provider === "mock" ? "mock" : "meta",
    wabaId: r.wabaId,
    phoneNumberId: r.phoneNumberId,
    displayPhone: r.displayPhone,
    verifiedName: r.verifiedName,
    qualityRating: r.qualityRating,
    status: r.status === "invalid" || r.status === "disconnected" ? r.status : "connected",
    templatesSyncedAt: iso(r.templatesSyncedAt),
    connectedAt: r.connectedAt.toISOString(),
  };
}

function toContact(r: ContactRow): WaContact {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    name: r.name,
    phone: r.phone,
    source: r.source,
    tags: r.tags,
    metadata: (r.metadata ?? {}) as Record<string, string>,
    consentStatus: r.consentStatus as ConsentStatus,
    consentAt: iso(r.consentAt),
    consentSource: r.consentSource,
    optedOutAt: iso(r.optedOutAt),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function contactColumns(c: WaContact): Prisma.WaContactUncheckedUpdateInput {
  return {
    name: c.name,
    phone: c.phone,
    source: c.source,
    tags: c.tags,
    metadata: json(c.metadata),
    consentStatus: c.consentStatus,
    consentAt: date(c.consentAt),
    consentSource: c.consentSource,
    optedOutAt: date(c.optedOutAt),
  };
}

function toConversation(r: ConversationRow): WaConversation {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    phone: r.phone,
    profileName: r.profileName,
    lastMessageAt: r.lastMessageAt.toISOString(),
    lastMessagePreview: r.lastMessagePreview,
    lastDirection: r.lastDirection === "out" ? "out" : "in",
    lastInboundAt: iso(r.lastInboundAt),
    unreadCount: r.unreadCount,
    createdAt: r.createdAt.toISOString(),
  };
}

function toMessage(r: MessageRow): WaMessage {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    conversationId: r.conversationId,
    direction: r.direction === "out" ? "out" : "in",
    type: r.type as WaMessageType,
    body: r.body,
    providerMessageId: r.providerMessageId,
    status: r.status as WaMessageStatus,
    error: r.error,
    sentById: r.sentById,
    createdAt: r.createdAt.toISOString(),
  };
}

function toTemplate(r: TemplateRow): WaTemplate {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    name: r.name,
    language: r.language,
    category: r.category,
    status: r.status,
    headerFormat: r.headerFormat as WaHeaderFormat,
    headerText: r.headerText,
    body: r.body,
    footer: r.footer,
    bodyVariables: r.bodyVariables,
    syncedAt: r.syncedAt.toISOString(),
  };
}

function toCampaign(r: CampaignRow): WaCampaign {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    title: r.title,
    templateId: r.templateId,
    variables: (r.variables ?? []) as unknown as VariableSpec[],
    mediaUrl: r.mediaUrl,
    audience: (r.audience ?? { type: "all" }) as unknown as Audience,
    status: r.status as CampaignStatus,
    scheduledFor: iso(r.scheduledFor),
    launchedAt: iso(r.launchedAt),
    completedAt: iso(r.completedAt),
    estimatedCost: r.estimatedCost,
    costCurrency: r.costCurrency,
    createdById: r.createdById,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function campaignColumns(p: CampaignPatch): Prisma.WaCampaignUncheckedUpdateManyInput {
  const d: Prisma.WaCampaignUncheckedUpdateManyInput = {};
  if (p.title !== undefined) d.title = p.title;
  if (p.templateId !== undefined) d.templateId = p.templateId;
  if (p.variables !== undefined) d.variables = json(p.variables);
  if (p.mediaUrl !== undefined) d.mediaUrl = p.mediaUrl;
  if (p.audience !== undefined) d.audience = json(p.audience);
  if (p.status !== undefined) d.status = p.status;
  if (p.scheduledFor !== undefined) d.scheduledFor = date(p.scheduledFor);
  if (p.launchedAt !== undefined) d.launchedAt = date(p.launchedAt);
  if (p.completedAt !== undefined) d.completedAt = date(p.completedAt);
  if (p.estimatedCost !== undefined) d.estimatedCost = p.estimatedCost;
  if (p.costCurrency !== undefined) d.costCurrency = p.costCurrency;
  return d;
}

function toRecipient(r: RecipientRow): WaRecipient {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    campaignId: r.campaignId,
    contactId: r.contactId,
    phone: r.phone,
    status: r.status as RecipientStatus,
    attempts: r.attempts,
    nextAttemptAt: r.nextAttemptAt.toISOString(),
    providerMessageId: r.providerMessageId,
    providerResponse: r.providerResponse ?? null,
    errorCode: r.errorCode,
    error: r.error,
    outcomeUnknown: r.outcomeUnknown,
    billable: r.billable,
    pricingCategory: r.pricingCategory,
    submittedAt: iso(r.submittedAt),
    sentAt: iso(r.sentAt),
    deliveredAt: iso(r.deliveredAt),
    readAt: iso(r.readAt),
    failedAt: iso(r.failedAt),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function recipientColumns(p: RecipientPatch): Prisma.WaCampaignRecipientUncheckedUpdateManyInput {
  const d: Prisma.WaCampaignRecipientUncheckedUpdateManyInput = {};
  if (p.status !== undefined) d.status = p.status;
  if (p.attempts !== undefined) d.attempts = p.attempts;
  if (p.nextAttemptAt !== undefined) d.nextAttemptAt = new Date(p.nextAttemptAt);
  if (p.providerMessageId !== undefined) d.providerMessageId = p.providerMessageId;
  if (p.providerResponse !== undefined && p.providerResponse !== null) d.providerResponse = json(p.providerResponse);
  if (p.errorCode !== undefined) d.errorCode = p.errorCode;
  if (p.error !== undefined) d.error = p.error;
  if (p.outcomeUnknown !== undefined) d.outcomeUnknown = p.outcomeUnknown;
  if (p.billable !== undefined) d.billable = p.billable;
  if (p.pricingCategory !== undefined) d.pricingCategory = p.pricingCategory;
  if (p.submittedAt !== undefined) d.submittedAt = date(p.submittedAt);
  if (p.sentAt !== undefined) d.sentAt = date(p.sentAt);
  if (p.deliveredAt !== undefined) d.deliveredAt = date(p.deliveredAt);
  if (p.readAt !== undefined) d.readAt = date(p.readAt);
  if (p.failedAt !== undefined) d.failedAt = date(p.failedAt);
  return d;
}

function toAudit(r: AuditRow): WaAuditEntry {
  return { id: r.id, workspaceId: r.workspaceId, actorId: r.actorId, action: r.action, entityType: r.entityType, entityId: r.entityId, detail: (r.detail ?? {}) as Record<string, unknown>, createdAt: r.createdAt.toISOString() };
}

/** PostgreSQL store through the shared Prisma client. Every query that has a workspace carries it in its `where`. */
export class PrismaWaStore implements WaStore {
  constructor(private readonly db: PrismaClient) {}

  // Account
  async getAccount(workspaceId: string) {
    const r = await this.db.waAccount.findUnique({ where: { workspaceId } });
    return r ? toAccount(r) : null;
  }
  async getAccountSecret(workspaceId: string) {
    const r = await this.db.waAccount.findUnique({ where: { workspaceId }, select: { secretEnc: true } });
    return r?.secretEnc ?? null;
  }
  async findAccountByPhoneNumberId(phoneNumberId: string) {
    const r = await this.db.waAccount.findUnique({ where: { phoneNumberId } });
    return r && r.status !== "disconnected" ? toAccount(r) : null;
  }
  async saveAccount(workspaceId: string, input: AccountSave) {
    const data = {
      provider: input.provider,
      wabaId: input.wabaId,
      phoneNumberId: input.phoneNumberId,
      displayPhone: input.displayPhone,
      verifiedName: input.verifiedName,
      qualityRating: input.qualityRating,
      secretEnc: input.secretEnc,
      status: "connected",
      templatesSyncedAt: null,
      connectedAt: new Date(),
    };
    try {
      return toAccount(await this.db.waAccount.upsert({ where: { workspaceId }, create: { workspaceId, ...data }, update: data }));
    } catch (err) {
      if (isUniqueViolation(err)) throw new PhoneNumberInUseError();
      throw err;
    }
  }
  async updateAccount(workspaceId: string, patch: AccountPatch) {
    const data: Prisma.WaAccountUpdateManyMutationInput = {};
    if (patch.status !== undefined) data.status = patch.status;
    if (patch.qualityRating !== undefined) data.qualityRating = patch.qualityRating;
    if (patch.displayPhone !== undefined) data.displayPhone = patch.displayPhone;
    if (patch.verifiedName !== undefined) data.verifiedName = patch.verifiedName;
    if (patch.templatesSyncedAt !== undefined) data.templatesSyncedAt = date(patch.templatesSyncedAt);
    const { count } = await this.db.waAccount.updateMany({ where: { workspaceId }, data });
    return count ? this.getAccount(workspaceId) : null;
  }
  async deleteAccount(workspaceId: string) {
    await this.db.waAccount.deleteMany({ where: { workspaceId } });
  }

  // Contacts
  async listContacts(workspaceId: string) {
    return (await this.db.waContact.findMany({ where: { workspaceId }, orderBy: { name: "asc" } })).map(toContact);
  }
  async getContact(workspaceId: string, id: string) {
    const r = await this.db.waContact.findFirst({ where: { id, workspaceId } });
    return r ? toContact(r) : null;
  }
  async createContact(workspaceId: string, input: Required<WaContactInput>) {
    const now = new Date();
    try {
      const r = await this.db.waContact.create({
        data: {
          workspaceId,
          name: input.name,
          phone: input.phone,
          source: input.source,
          tags: input.tags,
          metadata: json(input.metadata),
          consentStatus: input.consentStatus,
          consentAt: input.consentStatus === "opted_in" ? (date(input.consentAt) ?? now) : null,
          consentSource: input.consentSource,
          optedOutAt: input.consentStatus === "opted_out" ? now : null,
        },
      });
      return toContact(r);
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateContactError();
      throw err;
    }
  }
  async updateContact(workspaceId: string, id: string, patch: ContactPatch) {
    const current = await this.getContact(workspaceId, id);
    if (!current) return null;
    const next = applyContactPatch(current, patch, new Date().toISOString());
    try {
      const { count } = await this.db.waContact.updateMany({ where: { id, workspaceId }, data: contactColumns(next) });
      return count ? this.getContact(workspaceId, id) : null;
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateContactError();
      throw err;
    }
  }
  async deleteContact(workspaceId: string, id: string) {
    await this.db.waContact.deleteMany({ where: { id, workspaceId } });
  }
  async upsertContacts(workspaceId: string, inputs: Required<WaContactInput>[]): Promise<ContactImportOutcome> {
    const out: ContactImportOutcome = { created: 0, updated: 0, keptOptedOut: 0 };
    const existing = new Map((await this.db.waContact.findMany({ where: { workspaceId, phone: { in: inputs.map((i) => i.phone) } } })).map((r) => [r.phone, toContact(r)]));
    for (const input of inputs) {
      const found = existing.get(input.phone);
      if (!found) {
        try {
          await this.createContact(workspaceId, input);
          out.created++;
        } catch (err) {
          if (!(err instanceof DuplicateContactError)) throw err;
        }
        continue;
      }
      if (found.consentStatus === "opted_out") out.keptOptedOut++;
      await this.db.waContact.updateMany({ where: { id: found.id, workspaceId }, data: contactColumns(applyImportRow(found, input, new Date().toISOString())) });
      out.updated++;
    }
    return out;
  }
  async optOutByPhone(workspaceId: string, phone: string) {
    const { count } = await this.db.waContact.updateMany({
      where: { workspaceId, phone, optedOutAt: null },
      data: { consentStatus: "opted_out", optedOutAt: new Date(), consentAt: null },
    });
    return count;
  }

  // Templates
  async listTemplates(workspaceId: string) {
    return (await this.db.waTemplate.findMany({ where: { workspaceId }, orderBy: { name: "asc" } })).map(toTemplate);
  }
  async getTemplate(workspaceId: string, id: string) {
    const r = await this.db.waTemplate.findFirst({ where: { id, workspaceId } });
    return r ? toTemplate(r) : null;
  }
  async syncTemplates(workspaceId: string, syncs: WaTemplateSync[]) {
    const now = new Date();
    const seen = new Set<string>();
    for (const s of syncs) {
      seen.add(`${s.name}\u0000${s.language}`);
      await this.db.waTemplate.upsert({
        where: { workspaceId_name_language: { workspaceId, name: s.name, language: s.language } },
        create: { workspaceId, ...s, syncedAt: now },
        update: { ...s, syncedAt: now },
      });
    }
    const all = await this.db.waTemplate.findMany({ where: { workspaceId }, select: { id: true, name: true, language: true } });
    const gone = all.filter((t) => !seen.has(`${t.name}\u0000${t.language}`)).map((t) => t.id);
    if (gone.length) await this.db.waTemplate.updateMany({ where: { workspaceId, id: { in: gone } }, data: { status: "DELETED", syncedAt: now } });
    return this.listTemplates(workspaceId);
  }

  // Campaigns
  async listCampaigns(workspaceId: string) {
    return (await this.db.waCampaign.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" } })).map(toCampaign);
  }
  async getCampaign(workspaceId: string, id: string) {
    const r = await this.db.waCampaign.findFirst({ where: { id, workspaceId } });
    return r ? toCampaign(r) : null;
  }
  async createCampaign(workspaceId: string, input: CampaignCreate) {
    const r = await this.db.waCampaign.create({
      data: {
        workspaceId,
        title: input.title,
        templateId: input.templateId,
        variables: json(input.variables),
        mediaUrl: input.mediaUrl,
        audience: json(input.audience),
        scheduledFor: date(input.scheduledFor),
        createdById: input.createdById,
      },
    });
    return toCampaign(r);
  }
  async updateCampaign(workspaceId: string, id: string, patch: CampaignPatch) {
    const { count } = await this.db.waCampaign.updateMany({ where: { id, workspaceId }, data: campaignColumns(patch) });
    return count ? this.getCampaign(workspaceId, id) : null;
  }
  async transitionCampaign(workspaceId: string, id: string, from: CampaignStatus[], patch: CampaignPatch) {
    const { count } = await this.db.waCampaign.updateMany({ where: { id, workspaceId, status: { in: from } }, data: campaignColumns(patch) });
    return count ? this.getCampaign(workspaceId, id) : null;
  }
  async deleteCampaign(workspaceId: string, id: string) {
    await this.db.waCampaign.deleteMany({ where: { id, workspaceId } });
  }
  async listDueScheduledCampaigns(now: Date) {
    return (await this.db.waCampaign.findMany({ where: { status: "scheduled", scheduledFor: { lte: now } }, orderBy: { scheduledFor: "asc" } })).map(toCampaign);
  }

  // Recipients
  async enqueueRecipients(workspaceId: string, campaignId: string, rows: RecipientCreate[]) {
    if (rows.length === 0) return 0;
    const campaign = await this.db.waCampaign.findFirst({ where: { id: campaignId, workspaceId }, select: { id: true } });
    if (!campaign) return 0;
    // Only contacts of this workspace; the unique (campaignId, contactId) makes a repeat a no-op.
    const owned = new Set((await this.db.waContact.findMany({ where: { workspaceId, id: { in: rows.map((r) => r.contactId) } }, select: { id: true } })).map((c) => c.id));
    const data = rows
      .filter((r) => owned.has(r.contactId))
      .map((r) => ({ workspaceId, campaignId, contactId: r.contactId, phone: r.phone, status: r.status, error: r.error ?? null, errorCode: r.errorCode ?? null }));
    let created = 0;
    for (let i = 0; i < data.length; i += 1000) created += (await this.db.waCampaignRecipient.createMany({ data: data.slice(i, i + 1000), skipDuplicates: true })).count;
    return created;
  }
  async listRecipients(workspaceId: string, campaignId: string, filter: { status?: RecipientStatus; limit?: number; offset?: number } = {}) {
    const rows = await this.db.waCampaignRecipient.findMany({
      where: { workspaceId, campaignId, ...(filter.status ? { status: filter.status } : {}) },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: filter.offset,
      take: filter.limit,
    });
    return rows.map(toRecipient);
  }
  async getCampaignStats(workspaceId: string, campaignId: string): Promise<CampaignStats> {
    return statsFrom(await this.db.waCampaignRecipient.findMany({ where: { workspaceId, campaignId }, select: { status: true, billable: true, providerMessageId: true } }) as { status: RecipientStatus; billable: boolean | null; providerMessageId: string | null }[]);
  }
  async countPendingRecipients(workspaceId: string, campaignId: string) {
    return this.db.waCampaignRecipient.count({ where: { workspaceId, campaignId, status: { in: ["queued", "sending"] } } });
  }
  async claimDueRecipients(limit: number, now: Date, workspaceId?: string) {
    const candidates = await this.db.waCampaignRecipient.findMany({
      where: { status: "queued", nextAttemptAt: { lte: now }, ...(workspaceId ? { workspaceId } : {}), campaign: { status: { in: ["queued", "sending"] } } },
      orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }],
      take: limit,
      select: { id: true },
    });
    const claimed: WaRecipient[] = [];
    for (const { id } of candidates) {
      // Compare-and-set: only the worker whose update matches a still-queued row owns it.
      const { count } = await this.db.waCampaignRecipient.updateMany({ where: { id, status: "queued" }, data: { status: "sending", attempts: { increment: 1 } } });
      if (count !== 1) continue;
      const row = await this.db.waCampaignRecipient.findUnique({ where: { id } });
      if (row) claimed.push(toRecipient(row));
    }
    return claimed;
  }
  async updateRecipient(workspaceId: string, id: string, patch: RecipientPatch, ifStatus?: RecipientStatus) {
    const { count } = await this.db.waCampaignRecipient.updateMany({ where: { id, workspaceId, ...(ifStatus ? { status: ifStatus } : {}) }, data: recipientColumns(patch) });
    if (!count) return null;
    const row = await this.db.waCampaignRecipient.findFirst({ where: { id, workspaceId } });
    return row ? toRecipient(row) : null;
  }
  async findRecipientByMessageId(workspaceId: string, providerMessageId: string) {
    const r = await this.db.waCampaignRecipient.findFirst({ where: { workspaceId, providerMessageId } });
    return r ? toRecipient(r) : null;
  }
  async recoverStaleSending(olderThan: Date) {
    const now = new Date();
    const { count } = await this.db.waCampaignRecipient.updateMany({
      where: { status: "sending", updatedAt: { lt: olderThan } },
      data: { status: "failed", outcomeUnknown: true, failedAt: now, error: "Sending was interrupted; the message may or may not have been sent, so it was not retried." },
    });
    return count;
  }
  async skipQueuedRecipients(workspaceId: string, campaignId: string, reason: string) {
    const { count } = await this.db.waCampaignRecipient.updateMany({ where: { workspaceId, campaignId, status: "queued" }, data: { status: "skipped", error: reason } });
    return count;
  }

  // Audit
  // Inbox
  async recordInboundMessage(workspaceId: string, input: InboundMessageInput) {
    const at = new Date(input.at);
    try {
      return await this.db.$transaction(async (tx) => {
        const conv = await tx.waConversation.upsert({
          where: { workspaceId_phone: { workspaceId, phone: input.phone } },
          create: { workspaceId, phone: input.phone, lastMessageAt: at },
          update: {},
        });
        // A repeated wamid violates the unique index and rolls the whole transaction back (caught below).
        const message = await tx.waMessage.create({
          data: { workspaceId, conversationId: conv.id, direction: "in", type: input.type, body: input.body, providerMessageId: input.providerMessageId, status: "received", createdAt: at },
        });
        const newest = at >= conv.lastMessageAt;
        const updated = await tx.waConversation.update({
          where: { id: conv.id },
          data: {
            unreadCount: { increment: 1 },
            ...(input.profileName ? { profileName: input.profileName } : {}),
            ...(!conv.lastInboundAt || at > conv.lastInboundAt ? { lastInboundAt: at } : {}),
            ...(newest ? { lastMessageAt: at, lastMessagePreview: messagePreview(input.type, input.body), lastDirection: "in" } : {}),
          },
        });
        return { conversation: toConversation(updated), message: toMessage(message) };
      });
    } catch (err) {
      if (isUniqueViolation(err)) return null;
      throw err;
    }
  }
  async recordOutboundMessage(workspaceId: string, conversationId: string, input: OutboundMessageInput) {
    const at = new Date(input.at);
    return this.db.$transaction(async (tx) => {
      const conv = await tx.waConversation.findFirst({ where: { id: conversationId, workspaceId } });
      if (!conv) return null;
      const message = await tx.waMessage.create({
        data: { workspaceId, conversationId, direction: "out", type: "text", body: input.body, providerMessageId: input.providerMessageId, status: input.status, error: input.error, sentById: input.sentById, createdAt: at },
      });
      await tx.waConversation.update({ where: { id: conversationId }, data: { lastMessageAt: at, lastMessagePreview: messagePreview("text", input.body), lastDirection: "out" } });
      return toMessage(message);
    });
  }
  async listConversations(workspaceId: string, limit = 100) {
    return (await this.db.waConversation.findMany({ where: { workspaceId }, orderBy: { lastMessageAt: "desc" }, take: limit })).map(toConversation);
  }
  async getConversation(workspaceId: string, id: string) {
    const r = await this.db.waConversation.findFirst({ where: { id, workspaceId } });
    return r ? toConversation(r) : null;
  }
  async listMessages(workspaceId: string, conversationId: string, limit = 200) {
    const rows = await this.db.waMessage.findMany({ where: { workspaceId, conversationId }, orderBy: { createdAt: "desc" }, take: limit });
    return rows.reverse().map(toMessage);
  }
  async markConversationRead(workspaceId: string, id: string) {
    await this.db.waConversation.updateMany({ where: { id, workspaceId }, data: { unreadCount: 0 } });
  }
  async findMessageByProviderId(workspaceId: string, providerMessageId: string) {
    const r = await this.db.waMessage.findFirst({ where: { workspaceId, providerMessageId } });
    return r ? toMessage(r) : null;
  }
  async updateMessageStatus(workspaceId: string, id: string, patch: { status: WaMessageStatus; error?: string | null }, ifStatus: WaMessageStatus) {
    const { count } = await this.db.waMessage.updateMany({ where: { id, workspaceId, status: ifStatus }, data: { status: patch.status, ...(patch.error !== undefined ? { error: patch.error } : {}) } });
    if (count === 0) return null;
    const r = await this.db.waMessage.findFirst({ where: { id, workspaceId } });
    return r ? toMessage(r) : null;
  }

  async appendAudit(workspaceId: string, entry: AuditInput) {
    await this.db.waAuditLog.create({ data: { workspaceId, actorId: entry.actorId, action: entry.action, entityType: entry.entityType, entityId: entry.entityId ?? null, detail: json(entry.detail ?? {}) } });
  }
  async listAudit(workspaceId: string, limit = 100) {
    return (await this.db.waAuditLog.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" }, take: limit })).map(toAudit);
  }
}
