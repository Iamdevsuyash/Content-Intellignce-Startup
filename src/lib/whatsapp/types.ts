/**
 * WhatsApp marketing campaigns (Meta Cloud API). Bulk, consent-gated sends to a business's own customers.
 * Separate from retention (one-to-one patient follow-ups). See docs/guides/WHATSAPP_MARKETING.md.
 */

/** "opted_in": the customer agreed to marketing messages. "unknown": not recorded. "opted_out": never message. */
export type ConsentStatus = "opted_in" | "unknown" | "opted_out";

export interface WaContact {
  id: string;
  workspaceId: string;
  name: string;
  /** Digits only with country code. */
  phone: string;
  source: string;
  tags: string[];
  /** Business-specific fields (all string values). */
  metadata: Record<string, string>;
  consentStatus: ConsentStatus;
  /** ISO; when consent was given (null unless opted in). */
  consentAt: string | null;
  /** Where consent came from, e.g. "signup form", "in-store", "import". */
  consentSource: string;
  /** ISO; set means never message this person. */
  optedOutAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WaContactInput {
  name: string;
  phone: string;
  source?: string;
  tags?: string[];
  metadata?: Record<string, string>;
  consentStatus?: ConsentStatus;
  consentAt?: string | null;
  consentSource?: string;
}

export type WaHeaderFormat = "NONE" | "IMAGE" | "VIDEO" | "DOCUMENT" | "TEXT";

/** A template as Meta reports it. Only `APPROVED` templates can be sent. */
export interface WaTemplate {
  id: string;
  workspaceId: string;
  name: string;
  language: string;
  /** "MARKETING" | "UTILITY" | "AUTHENTICATION" */
  category: string;
  /** "APPROVED" | "PENDING" | "REJECTED" | "PAUSED" | "DISABLED" ... */
  status: string;
  headerFormat: WaHeaderFormat;
  headerText: string;
  body: string;
  footer: string;
  bodyVariables: number;
  syncedAt: string;
}

/** What Meta says about a template (the sync input, before it gets an id). */
export type WaTemplateSync = Omit<WaTemplate, "id" | "workspaceId" | "syncedAt">;

/** Where a template placeholder's value comes from. For `contact.meta`, `value` is the metadata key. */
export interface VariableSpec {
  source: "contact.name" | "contact.firstName" | "contact.phone" | "contact.meta" | "literal";
  value: string;
  /** Used when the contact has no value for the field. Without it such a contact is skipped. */
  fallback?: string;
}

export type Audience = { type: "all" } | { type: "tags"; tags: string[] };

export type CampaignStatus = "draft" | "scheduled" | "queued" | "sending" | "paused" | "completed" | "cancelled" | "failed";

export interface WaCampaign {
  id: string;
  workspaceId: string;
  title: string;
  templateId: string;
  variables: VariableSpec[];
  mediaUrl: string | null;
  audience: Audience;
  status: CampaignStatus;
  scheduledFor: string | null;
  launchedAt: string | null;
  completedAt: string | null;
  estimatedCost: number | null;
  costCurrency: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export type RecipientStatus = "queued" | "sending" | "submitted" | "sent" | "delivered" | "read" | "failed" | "skipped";

export interface WaRecipient {
  id: string;
  workspaceId: string;
  campaignId: string;
  contactId: string;
  phone: string;
  status: RecipientStatus;
  attempts: number;
  nextAttemptAt: string;
  providerMessageId: string | null;
  providerResponse: unknown;
  errorCode: string | null;
  error: string | null;
  /** A send may or may not have reached Meta (timeout); never retried automatically. */
  outcomeUnknown: boolean;
  billable: boolean | null;
  pricingCategory: string | null;
  submittedAt: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  failedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The connected account as the browser may see it: never the token. */
export interface WaAccount {
  id: string;
  workspaceId: string;
  provider: "meta" | "mock";
  wabaId: string;
  phoneNumberId: string;
  displayPhone: string;
  verifiedName: string;
  qualityRating: string | null;
  status: "connected" | "invalid" | "disconnected";
  templatesSyncedAt: string | null;
  connectedAt: string;
}

export interface WaAuditEntry {
  id: string;
  workspaceId: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
}

/** Counts derived from recipient rows only (never from anything the provider has not reported). */
export interface CampaignStats {
  selected: number;
  queued: number;
  submitted: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  skipped: number;
  /** Messages Meta reported as billable. */
  billable: number;
}

/** Inbox (flag `whatsappInbox`): a customer's chat with the business, keyed by the customer's number. */
export interface WaConversation {
  id: string;
  workspaceId: string;
  /** Digits only with country code. */
  phone: string;
  /** The customer's WhatsApp profile name ("" when Meta sent none). */
  profileName: string;
  lastMessageAt: string;
  lastMessagePreview: string;
  lastDirection: "in" | "out";
  /** ISO; when the customer last wrote. Free-form replies are allowed for 24 hours after it. */
  lastInboundAt: string | null;
  unreadCount: number;
  createdAt: string;
}

export type WaMessageType = "text" | "image" | "video" | "audio" | "document" | "sticker" | "location" | "contacts" | "button" | "unsupported";

/** in: "received". out: what Meta last reported about the reply. */
export type WaMessageStatus = "received" | "submitted" | "sent" | "delivered" | "read" | "failed";

export interface WaMessage {
  id: string;
  workspaceId: string;
  conversationId: string;
  direction: "in" | "out";
  type: WaMessageType;
  /** The text, or a media message's caption ("" when none). */
  body: string;
  providerMessageId: string | null;
  status: WaMessageStatus;
  error: string | null;
  sentById: string | null;
  createdAt: string;
}
