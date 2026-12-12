/**
 * Patient/customer retention. Phase 0: Sitare prepares who to contact and what to say, the owner
 * sends it from their own WhatsApp (`wa.me` link). Phase 1 foundation: an optional, provider-agnostic
 * WhatsApp Business API send (see ./providers and ./send.ts). See docs/plans/RETENTION.md.
 */

export const RETENTION_LANGUAGES = ["en", "hi"] as const;
export type RetentionLanguage = (typeof RETENTION_LANGUAGES)[number];

export const OUTREACH_KINDS = ["appointment", "followup", "recall", "review"] as const;
export type OutreachKind = (typeof OUTREACH_KINDS)[number];

/** "confirmed": the person agreed to hear from the business. "unknown": not recorded. */
export type ConsentStatus = "confirmed" | "unknown";

export interface RetentionContact {
  id: string;
  workspaceId: string;
  name: string;
  /** Digits only with country code, e.g. 919876543210. */
  phone: string;
  language: RetentionLanguage;
  treatment: string;
  /** Calendar dates ("YYYY-MM-DD") in the workspace's timezone. */
  lastVisitOn: string | null;
  recallAfterDays: number | null;
  followUpOn: string | null;
  /** ISO timestamp. */
  appointmentAt: string | null;
  consent: ConsentStatus;
  /** ISO timestamp; set means never message this person. */
  optedOutAt: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

/** The fields a caller supplies; everything but name and phone is optional. */
export interface RetentionContactInput {
  name: string;
  phone: string;
  language?: RetentionLanguage;
  treatment?: string;
  lastVisitOn?: string | null;
  recallAfterDays?: number | null;
  followUpOn?: string | null;
  appointmentAt?: string | null;
  consent?: ConsentStatus;
  notes?: string;
}

export type RetentionContactUpdate = Partial<RetentionContactInput> & { optedOut?: boolean };

/** How a message went out: the owner's own WhatsApp via a link, or a WhatsApp Business API provider. */
export type OutreachChannel = "whatsapp-link" | "whatsapp-api";

/**
 * Where a message stands. `opened`: a wa.me link was opened (phase 0; Sitare cannot see more).
 * API sends move `pending` (recorded, not yet handed over) → `queued`/`sent` → `delivered` → `read`,
 * or end `failed`. `blocked`: Sitare refused to send (opted out, no consent, cooldown, compliance);
 * nothing left the building. Only `failed` and `blocked` rows do not count toward the cooldown.
 */
export type OutreachStatus = "opened" | "pending" | "queued" | "sent" | "delivered" | "read" | "failed" | "blocked";

export interface RetentionOutreach {
  id: string;
  workspaceId: string;
  contactId: string;
  kind: OutreachKind;
  channel: OutreachChannel;
  status: OutreachStatus;
  /** API sends: the provider that carried it ("twilio", "mock"). */
  provider: string | null;
  /** API sends: the provider's message id, what delivery callbacks refer to. */
  providerMessageId: string | null;
  /** Why a message failed or was blocked; null otherwise. */
  error: string | null;
  language: RetentionLanguage;
  message: string;
  createdAt: string;
  updatedAt: string;
}

/** A new outreach row. Without `channel` and `status` it is a phase 0 "opened a wa.me link" record. */
export interface OutreachCreate {
  contactId: string;
  kind: OutreachKind;
  language: RetentionLanguage;
  message: string;
  channel?: OutreachChannel;
  status?: OutreachStatus;
  provider?: string | null;
  error?: string | null;
}

/** What may change on an outreach row after it is created. */
export interface OutreachUpdate {
  status?: OutreachStatus;
  providerMessageId?: string | null;
  error?: string | null;
}

export type DueReasonCode = "appointmentToday" | "appointmentTomorrow" | "followupToday" | "followupOverdue" | "recallSince" | "reviewAfterVisit";

/** One line of the daily list: a contact, why they are due, and the message prepared for them. */
export interface DueItem {
  contact: RetentionContact;
  kind: OutreachKind;
  /** Days overdue (0 = due today); for appointments, hours until the visit are not shown. */
  overdueDays: number;
  /** Plain-English reason (used in tests and logs); the interface renders `reasonCode` in the owner's language. */
  reason: string;
  /** Which reason applies, so the interface can word it in its own language. */
  reasonCode: DueReasonCode;
  /** The number the reason mentions: days overdue, days since the last visit (0 when it has none). */
  reasonDays: number;
  message: string;
  whatsappUrl: string;
}
