import type { PlanId } from "@/lib/plans";

export const PAYMENT_STATUSES = ["pending", "approved", "rejected"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** How many months one payment can buy. Monthly is the recurring default. */
export const BILLING_MONTH_OPTIONS = [1, 3, 12] as const;
export type BillingMonths = (typeof BILLING_MONTH_OPTIONS)[number];

/** A payment as the business and the admin see it. Dates are ISO strings. */
export interface Payment {
  id: string;
  workspaceId: string;
  plan: PlanId;
  months: number;
  amountPaise: number;
  currency: "INR";
  method: "upi_qr";
  /** 12-digit UPI reference (UTR). */
  reference: string;
  payerName: string;
  payerVpa: string;
  paidOn: string;
  hasProof: boolean;
  status: PaymentStatus;
  submittedById: string | null;
  reviewedById: string | null;
  reviewedAt: string | null;
  reviewNote: string;
  periodStart: string | null;
  periodEnd: string | null;
  createdAt: string;
}

/** Server-side only: includes where the screenshot is stored. Never sent to a browser. */
export interface PaymentRecord extends Payment {
  proofPath: string | null;
}

export interface PaymentCreate {
  workspaceId: string;
  plan: PlanId;
  months: number;
  amountPaise: number;
  reference: string;
  payerName: string;
  payerVpa: string;
  paidOn: Date;
  proofPath: string | null;
  submittedById: string | null;
}

export interface PaymentDecision {
  status: "approved" | "rejected";
  reviewedById: string;
  reviewedAt: Date;
  reviewNote: string;
  periodStart: Date | null;
  periodEnd: Date | null;
}

/**
 * - none: never paid (the workspace keeps the default plan)
 * - active: paid up; `renewalDue` once the end is near
 * - grace: the period ended a few days ago; the plan still works while they renew
 * - lapsed: grace is over; the workspace is back on the default plan
 */
export type SubscriptionStatus = "none" | "active" | "grace" | "lapsed";

export interface Subscription {
  status: SubscriptionStatus;
  /** The paid plan, while active or in grace; the last paid plan when lapsed; null when never paid. */
  plan: PlanId | null;
  periodEnd: string | null;
  /** Whole days until the period ends (negative once it has ended). */
  daysLeft: number;
  /** Time to pay for the next period: near the end, in grace, or lapsed. */
  renewalDue: boolean;
}
