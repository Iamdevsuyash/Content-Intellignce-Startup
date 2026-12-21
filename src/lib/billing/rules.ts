/**
 * Billing rules with no I/O: amounts, UPI references, and how approved payments become a subscription.
 * Kept pure so they are tested directly (tests/billing.test.ts).
 */
import { addMonths } from "date-fns";
import { PLANS, type PlanId } from "@/lib/plans";
import type { Subscription } from "./types";

const DAY_MS = 86_400_000;

/** UPI transaction reference (UTR/RRN): 12 digits. Apps print it with spaces sometimes. */
export function normaliseReference(input: string): string | null {
  const digits = input.replace(/[\s-]/g, "");
  return /^\d{12}$/.test(digits) ? digits : null;
}

/** A UPI id (VPA) such as name@okbank. */
export const VPA_PATTERN = /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/;

/** What one payment must be, in paise: the plan's monthly list price x months, plus GST when configured. */
export function amountPaise(plan: PlanId, months: number, gstPercent: number): number {
  const base = PLANS[plan].priceInr * 100 * months;
  return Math.round(base * (1 + gstPercent / 100));
}

export function formatInr(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/**
 * A `upi://pay` link with the payee, exact amount and a note, so a phone opens its UPI app pre-filled.
 * The note carries a short code the admin can match against the bank statement.
 */
export function upiPayLink(p: { upiId: string; payeeName: string; amountPaise: number; note: string }): string {
  const q = new URLSearchParams({ pa: p.upiId, pn: p.payeeName, am: (p.amountPaise / 100).toFixed(2), cu: "INR", tn: p.note.slice(0, 50) });
  return `upi://pay?${q.toString()}`;
}

/** Short code to put in the UPI note: lets the admin tell which workspace paid. */
export function paymentNote(workspaceId: string, plan: PlanId): string {
  return `Sitare ${PLANS[plan].name} ${workspaceId.slice(-6).toUpperCase()}`;
}

interface PaidPeriod {
  plan: PlanId;
  periodStart: string | Date | null;
  periodEnd: string | Date | null;
}

export interface SubscriptionOptions {
  graceDays: number;
  /** Days before the end when renewal is flagged as due. */
  reminderDays: number;
}

/**
 * The subscription from the approved payments' periods. The plan in effect is the one whose period
 * started most recently (a plan switch starts on approval); its end is the furthest end of that period
 * and any renewals queued after it.
 */
export function subscriptionFrom(approved: PaidPeriod[], now: Date, opts: SubscriptionOptions): Subscription {
  const periods = approved
    .filter((p) => p.periodStart && p.periodEnd)
    .map((p) => ({ plan: p.plan, start: new Date(p.periodStart!).getTime(), end: new Date(p.periodEnd!).getTime() }))
    .sort((a, b) => a.start - b.start);
  if (periods.length === 0) return { status: "none", plan: null, periodEnd: null, daysLeft: 0, renewalDue: false };

  const t = now.getTime();
  const started = periods.filter((p) => p.start <= t);
  const current = started.length ? started[started.length - 1] : periods[0];
  const end = Math.max(...periods.filter((p) => p.start >= current.start).map((p) => p.end));
  const daysLeft = Math.ceil((end - t) / DAY_MS);

  const status = t < end ? "active" : t < end + opts.graceDays * DAY_MS ? "grace" : "lapsed";
  return {
    status,
    plan: current.plan,
    periodEnd: new Date(end).toISOString(),
    daysLeft,
    renewalDue: status !== "active" || daysLeft <= opts.reminderDays,
  };
}

/**
 * The period an approved payment buys.
 * - Same plan while active or in grace: a renewal, it continues from the current end (no gap, no overlap).
 * - Otherwise it starts at approval. When switching from another plan that is still active, the unused
 *   time is not lost: it is converted by price into extra time on the new plan.
 */
export function periodForApproval(p: { plan: PlanId; months: number; approvedAt: Date; current: Subscription }): { start: Date; end: Date } {
  const { plan, months, approvedAt, current } = p;
  const currentEnd = current.periodEnd ? new Date(current.periodEnd) : null;
  const ongoing = current.status === "active" || current.status === "grace";

  if (ongoing && current.plan === plan && currentEnd) {
    return { start: currentEnd, end: addMonths(currentEnd, months) };
  }

  let creditMs = 0;
  if (current.status === "active" && current.plan && current.plan !== plan && currentEnd) {
    const unusedMs = Math.max(0, currentEnd.getTime() - approvedAt.getTime());
    creditMs = Math.floor((unusedMs * PLANS[current.plan].priceInr) / PLANS[plan].priceInr);
  }
  return { start: approvedAt, end: new Date(addMonths(approvedAt, months).getTime() + creditMs) };
}
