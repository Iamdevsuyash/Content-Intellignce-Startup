import { addDays, daysBetween, localDate } from "./dates";
import { buildMessage } from "./messages";
import { whatsappUrl } from "./phone";
import { countsTowardCooldown } from "./status";
import type { DueItem, OutreachKind, RetentionContact, RetentionOutreach } from "./types";

/** Hours before the same kind of message to the same person may appear on the list again. */
export const COOLDOWN_HOURS: Record<OutreachKind, number> = {
  appointment: 18,
  followup: 72,
  recall: 30 * 24,
  // Ask a person for a review at most twice a year, whatever they visit for.
  review: 180 * 24,
};

/** Review requests go out from the day of the visit until this many days after it, while it is fresh. */
export const REVIEW_WINDOW_DAYS = 3;

/** Appointments are listed from this many calendar days ahead (0 = today only, 1 = today and tomorrow). */
const APPOINTMENT_LOOKAHEAD_DAYS = 1;

const KIND_ORDER: Record<OutreachKind, number> = { appointment: 0, followup: 1, review: 2, recall: 3 };

export interface QueueOptions {
  now: Date;
  timeZone: string;
  clinic: string;
  /** The business's Google review link; without one, nobody is listed for a review request. */
  reviewUrl?: string;
}

/**
 * Whether the person already got (or is getting) this kind of message within its cooldown, by any
 * channel. Failed and blocked attempts never reached them, so they do not count.
 */
export function recentlyContacted(history: RetentionOutreach[], contactId: string, kind: OutreachKind, now: Date): boolean {
  const cutoff = now.getTime() - COOLDOWN_HOURS[kind] * 3_600_000;
  return history.some((o) => o.contactId === contactId && o.kind === kind && countsTowardCooldown(o.status) && Date.parse(o.createdAt) >= cutoff);
}

/**
 * The kind of nudge a contact is due for right now, or null. A person gets at most one item:
 * an upcoming appointment beats an open follow-up, which beats a return-visit recall (someone
 * with a booking is already coming, so no recall is shown).
 */
function dueKind(c: RetentionContact, today: string, now: Date, timeZone: string, canAskReview: boolean): Pick<DueItem, "kind" | "overdueDays" | "reason" | "reasonCode" | "reasonDays"> | null {
  if (c.appointmentAt) {
    const at = new Date(c.appointmentAt);
    if (at.getTime() > now.getTime()) {
      const ahead = daysBetween(today, localDate(at, timeZone));
      if (ahead <= APPOINTMENT_LOOKAHEAD_DAYS) {
        return { kind: "appointment", overdueDays: 0, reason: ahead === 0 ? "Appointment today" : "Appointment tomorrow", reasonCode: ahead === 0 ? "appointmentToday" : "appointmentTomorrow", reasonDays: ahead };
      }
      // Already booked for later: nothing else to chase until the visit has happened.
      return null;
    }
  }
  if (c.followUpOn && c.followUpOn <= today) {
    const late = daysBetween(c.followUpOn, today);
    return {
      kind: "followup",
      overdueDays: late,
      reason: late === 0 ? "Follow-up due today" : `Follow-up ${late} day${late === 1 ? "" : "s"} overdue`,
      reasonCode: late === 0 ? "followupToday" : "followupOverdue",
      reasonDays: late,
    };
  }
  if (canAskReview && c.lastVisitOn && c.lastVisitOn <= today) {
    const since = daysBetween(c.lastVisitOn, today);
    if (since <= REVIEW_WINDOW_DAYS) {
      return { kind: "review", overdueDays: 0, reason: since === 0 ? "Visited today" : `Visited ${since} day${since === 1 ? "" : "s"} ago`, reasonCode: "reviewAfterVisit", reasonDays: since };
    }
  }
  if (c.lastVisitOn && c.recallAfterDays) {
    const dueOn = addDays(c.lastVisitOn, c.recallAfterDays);
    if (dueOn <= today) {
      const since = daysBetween(c.lastVisitOn, today);
      return { kind: "recall", overdueDays: daysBetween(dueOn, today), reason: `Last visit ${since} days ago`, reasonCode: "recallSince", reasonDays: since };
    }
  }
  return null;
}

/**
 * Today's list: who should hear from the clinic, why, and the message ready to send. People who
 * opted out are never listed; a message already opened in WhatsApp recently is not listed again
 * until its cooldown passes.
 */
export function buildDueList(contacts: RetentionContact[], history: RetentionOutreach[], { now, timeZone, clinic, reviewUrl = "" }: QueueOptions): DueItem[] {
  const today = localDate(now, timeZone);
  const items: DueItem[] = [];
  for (const contact of contacts) {
    if (contact.optedOutAt) continue;
    // A review request needs the link, and goes to someone only once within its cooldown.
    const canAskReview = Boolean(reviewUrl) && !recentlyContacted(history, contact.id, "review", now);
    const due = dueKind(contact, today, now, timeZone, canAskReview);
    if (!due || recentlyContacted(history, contact.id, due.kind, now)) continue;
    const message = buildMessage(due.kind, contact, contact.language, clinic, timeZone, reviewUrl);
    items.push({ contact, ...due, message, whatsappUrl: whatsappUrl(contact.phone, message) });
  }
  return items.sort((a, b) => {
    if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    if (a.kind === "appointment") return Date.parse(a.contact.appointmentAt!) - Date.parse(b.contact.appointmentAt!);
    return b.overdueDays - a.overdueDays || a.contact.name.localeCompare(b.contact.name);
  });
}
