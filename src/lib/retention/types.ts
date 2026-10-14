/**
 * Patient/customer retention, phase 0: Sitare prepares who to contact and what to say, the owner
 * sends it from their own WhatsApp. Nothing here talks to WhatsApp or any provider; see
 * docs/RETENTION.md for the phases that follow.
 */

export const RETENTION_LANGUAGES = ["en", "hi"] as const;
export type RetentionLanguage = (typeof RETENTION_LANGUAGES)[number];

export const OUTREACH_KINDS = ["appointment", "followup", "recall"] as const;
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

export interface RetentionOutreach {
  id: string;
  workspaceId: string;
  contactId: string;
  kind: OutreachKind;
  channel: "whatsapp-link";
  language: RetentionLanguage;
  message: string;
  createdAt: string;
}

export interface OutreachCreate {
  contactId: string;
  kind: OutreachKind;
  language: RetentionLanguage;
  message: string;
}

export type DueReasonCode = "appointmentToday" | "appointmentTomorrow" | "followupToday" | "followupOverdue" | "recallSince";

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
