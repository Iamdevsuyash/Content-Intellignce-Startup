import type {
  Audience,
  CampaignStats,
  CampaignStatus,
  RecipientStatus,
  VariableSpec,
  WaAccount,
  WaAuditEntry,
  WaCampaign,
  WaContact,
  WaContactInput,
  WaConversation,
  WaMessage,
  WaMessageStatus,
  WaMessageType,
  WaRecipient,
  WaTemplate,
  WaTemplateSync,
} from "./types";

export class DuplicateContactError extends Error {
  constructor() {
    super("A contact with this phone number already exists");
  }
}

export class PhoneNumberInUseError extends Error {
  constructor() {
    super("This WhatsApp phone number is already connected to another workspace");
  }
}

export interface AccountSave {
  provider: "meta" | "mock";
  wabaId: string;
  phoneNumberId: string;
  displayPhone: string;
  verifiedName: string;
  qualityRating: string | null;
  /** Already encrypted (see credentials.ts). The store never sees the token itself. */
  secretEnc: string;
}

export interface AccountPatch {
  status?: WaAccount["status"];
  qualityRating?: string | null;
  displayPhone?: string;
  verifiedName?: string;
  templatesSyncedAt?: string | null;
}

/** A change to a contact made on purpose by a person (a file import goes through upsertContacts and mergeConsent). */
export interface ContactPatch {
  name?: string;
  phone?: string;
  source?: string;
  tags?: string[];
  metadata?: Record<string, string>;
  consentStatus?: WaContact["consentStatus"];
  consentAt?: string | null;
  consentSource?: string;
}

export interface CampaignCreate {
  title: string;
  templateId: string;
  variables: VariableSpec[];
  mediaUrl: string | null;
  audience: Audience;
  scheduledFor: string | null;
  createdById: string | null;
}

export interface CampaignPatch {
  title?: string;
  templateId?: string;
  variables?: VariableSpec[];
  mediaUrl?: string | null;
  audience?: Audience;
  status?: CampaignStatus;
  scheduledFor?: string | null;
  launchedAt?: string | null;
  completedAt?: string | null;
  estimatedCost?: number | null;
  costCurrency?: string | null;
}

/** A recipient row to create: queued to send, or recorded as skipped with the reason. */
export interface RecipientCreate {
  contactId: string;
  phone: string;
  status: "queued" | "skipped";
  error?: string | null;
  errorCode?: string | null;
}

export interface RecipientPatch {
  status?: RecipientStatus;
  attempts?: number;
  nextAttemptAt?: string;
  providerMessageId?: string | null;
  providerResponse?: unknown;
  errorCode?: string | null;
  error?: string | null;
  outcomeUnknown?: boolean;
  billable?: boolean | null;
  pricingCategory?: string | null;
  submittedAt?: string | null;
  sentAt?: string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  failedAt?: string | null;
}

export interface AuditInput {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  detail?: Record<string, unknown>;
}

/** A customer's message from a webhook. */
export interface InboundMessageInput {
  phone: string;
  profileName: string;
  providerMessageId: string | null;
  type: WaMessageType;
  body: string;
  /** ISO; Meta's timestamp. */
  at: string;
}

/** A reply typed in the inbox, after Meta answered (or refused). */
export interface OutboundMessageInput {
  body: string;
  providerMessageId: string | null;
  status: "submitted" | "failed";
  error: string | null;
  sentById: string | null;
  at: string;
}

/** The first characters of a message, for the conversation list. */
export function messagePreview(type: WaMessageType, body: string): string {
  const text = body.replace(/\s+/g, " ").trim();
  const label = type === "text" ? "" : `[${type}]`;
  return [label, text].filter(Boolean).join(" ").slice(0, 120);
}

export interface ContactImportOutcome {
  created: number;
  updated: number;
  /** Rows for people who had already opted out; their consent was left alone. */
  keptOptedOut: number;
}

/**
 * Persistence for WhatsApp marketing, kept apart from the main Repository so the module can be added or
 * removed without touching it. Every method that takes a `workspaceId` is scoped to it: an id from another
 * workspace behaves as "not found". The few that do not (claiming due work, finding the workspace for a
 * webhook) exist because cron and Meta callbacks carry no session, and say so.
 */
export interface WaStore {
  // Account
  getAccount(workspaceId: string): Promise<WaAccount | null>;
  /** The encrypted token, only for sending. Never returned to a browser. */
  getAccountSecret(workspaceId: string): Promise<string | null>;
  /** Webhooks identify the receiving number, not a workspace. This is how an event finds its workspace. */
  findAccountByPhoneNumberId(phoneNumberId: string): Promise<WaAccount | null>;
  /** Throws PhoneNumberInUseError when another workspace holds the number. Replaces this workspace's account. */
  saveAccount(workspaceId: string, input: AccountSave): Promise<WaAccount>;
  updateAccount(workspaceId: string, patch: AccountPatch): Promise<WaAccount | null>;
  deleteAccount(workspaceId: string): Promise<void>;

  // Contacts
  listContacts(workspaceId: string): Promise<WaContact[]>;
  getContact(workspaceId: string, id: string): Promise<WaContact | null>;
  /** Throws DuplicateContactError when the workspace already has the number. */
  createContact(workspaceId: string, input: Required<WaContactInput>): Promise<WaContact>;
  /** Throws DuplicateContactError when the new number belongs to another contact. Opting out sets `optedOutAt`; opting back in clears it. */
  updateContact(workspaceId: string, id: string, patch: ContactPatch): Promise<WaContact | null>;
  deleteContact(workspaceId: string, id: string): Promise<void>;
  /** Creates or updates by phone. Consent merges through mergeConsent: an opt-out is never cleared and consent is never downgraded. */
  upsertContacts(workspaceId: string, inputs: Required<WaContactInput>[]): Promise<ContactImportOutcome>;
  /** Opts out the contact with this phone in this workspace only (a STOP sent to this workspace's number). Returns how many changed. */
  optOutByPhone(workspaceId: string, phone: string): Promise<number>;

  // Templates
  listTemplates(workspaceId: string): Promise<WaTemplate[]>;
  getTemplate(workspaceId: string, id: string): Promise<WaTemplate | null>;
  /** Upserts what Meta reports; templates Meta no longer lists get status "DELETED" (campaigns may still refer to them). */
  syncTemplates(workspaceId: string, templates: WaTemplateSync[]): Promise<WaTemplate[]>;

  // Campaigns
  listCampaigns(workspaceId: string): Promise<WaCampaign[]>;
  getCampaign(workspaceId: string, id: string): Promise<WaCampaign | null>;
  createCampaign(workspaceId: string, input: CampaignCreate): Promise<WaCampaign>;
  updateCampaign(workspaceId: string, id: string, patch: CampaignPatch): Promise<WaCampaign | null>;
  /** Changes a campaign only if it is currently in one of `from`; null otherwise. Makes launch and cancel safe against double clicks. */
  transitionCampaign(workspaceId: string, id: string, from: CampaignStatus[], patch: CampaignPatch): Promise<WaCampaign | null>;
  deleteCampaign(workspaceId: string, id: string): Promise<void>;
  /** Scheduled campaigns whose time has come, in any workspace (cron has no session). */
  listDueScheduledCampaigns(now: Date): Promise<WaCampaign[]>;

  // Recipients (the send queue)
  /** Creates rows; a contact already in the campaign is left alone (the unique pair is the idempotency key). Returns how many were created. */
  enqueueRecipients(workspaceId: string, campaignId: string, rows: RecipientCreate[]): Promise<number>;
  listRecipients(workspaceId: string, campaignId: string, filter?: { status?: RecipientStatus; limit?: number; offset?: number }): Promise<WaRecipient[]>;
  getCampaignStats(workspaceId: string, campaignId: string): Promise<CampaignStats>;
  /** How many recipients are still `queued` or `sending`. */
  countPendingRecipients(workspaceId: string, campaignId: string): Promise<number>;
  /**
   * Claims up to `limit` queued recipients whose time has come, in campaigns that are `queued` or `sending`,
   * moving each to `sending` with `attempts + 1`. Each claim is atomic, so two workers never hold the same row.
   * `workspaceId` narrows it to one tenant (the "process now" button); without it, all tenants (cron).
   */
  claimDueRecipients(limit: number, now: Date, workspaceId?: string): Promise<WaRecipient[]>;
  /** Changes a recipient. With `ifStatus`, only when it is still in that status (compare-and-set); returns null when not applied. */
  updateRecipient(workspaceId: string, id: string, patch: RecipientPatch, ifStatus?: RecipientStatus): Promise<WaRecipient | null>;
  findRecipientByMessageId(workspaceId: string, providerMessageId: string): Promise<WaRecipient | null>;
  /** Rows stuck in `sending` since before `olderThan` (a crashed worker) become failed with an unknown outcome; they are never re-sent. */
  recoverStaleSending(olderThan: Date): Promise<number>;
  /** Moves every still-queued recipient of a campaign to `skipped` (cancel). Returns how many. */
  skipQueuedRecipients(workspaceId: string, campaignId: string, reason: string): Promise<number>;

  // Inbox (flag `whatsappInbox`)
  /**
   * Stores a customer's message in the conversation for its number (created when new) and counts it as unread.
   * Returns null when a message with the same provider id is already stored: Meta retries webhooks.
   */
  recordInboundMessage(workspaceId: string, input: InboundMessageInput): Promise<{ conversation: WaConversation; message: WaMessage } | null>;
  /** Stores a reply in the conversation. Null when the conversation is not in this workspace. */
  recordOutboundMessage(workspaceId: string, conversationId: string, input: OutboundMessageInput): Promise<WaMessage | null>;
  /** Most recent first. */
  listConversations(workspaceId: string, limit?: number): Promise<WaConversation[]>;
  getConversation(workspaceId: string, id: string): Promise<WaConversation | null>;
  /** The latest `limit` messages, oldest first. */
  listMessages(workspaceId: string, conversationId: string, limit?: number): Promise<WaMessage[]>;
  markConversationRead(workspaceId: string, id: string): Promise<void>;
  findMessageByProviderId(workspaceId: string, providerMessageId: string): Promise<WaMessage | null>;
  /** Compare-and-set on the status, like updateRecipient. Null when not applied. */
  updateMessageStatus(workspaceId: string, id: string, patch: { status: WaMessageStatus; error?: string | null }, ifStatus: WaMessageStatus): Promise<WaMessage | null>;

  // Audit
  appendAudit(workspaceId: string, entry: AuditInput): Promise<void>;
  listAudit(workspaceId: string, limit?: number): Promise<WaAuditEntry[]>;
}

export function emptyStats(): CampaignStats {
  return { selected: 0, queued: 0, submitted: 0, sent: 0, delivered: 0, read: 0, failed: 0, skipped: 0, billable: 0 };
}

/**
 * Stats from recipient rows. `sent`, `delivered` and `read` are cumulative (a read message was also delivered
 * and sent) so they read as funnel stages; `submitted` is everything Meta accepted, including messages it later
 * reported as failed (they have a provider message id).
 */
export function statsFrom(rows: Pick<WaRecipient, "status" | "billable" | "providerMessageId">[]): CampaignStats {
  const s = emptyStats();
  for (const r of rows) {
    s.selected++;
    if (r.billable) s.billable++;
    switch (r.status) {
      case "queued":
      case "sending":
        s.queued++;
        break;
      case "submitted":
        s.submitted++;
        break;
      case "sent":
        s.submitted++;
        s.sent++;
        break;
      case "delivered":
        s.submitted++;
        s.sent++;
        s.delivered++;
        break;
      case "read":
        s.submitted++;
        s.sent++;
        s.delivered++;
        s.read++;
        break;
      case "failed":
        if (r.providerMessageId) s.submitted++;
        s.failed++;
        break;
      case "skipped":
        s.skipped++;
        break;
    }
  }
  return s;
}
