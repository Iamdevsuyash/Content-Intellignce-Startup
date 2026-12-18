import type { PlanId } from "@/lib/plans";

export const PAYMENT_STATUSES = ["pending", "approved", "rejected"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * How a payment reached us. `upi_qr` is the owner paying the shown QR and reporting the UTR (needs approval);
 * the others are recorded by a billing admin for money received directly, and are approved on entry.
 */
export const PAYMENT_METHODS = ["upi_qr", "upi_direct", "bank_transfer", "cash"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
/** Methods a billing admin can record by hand. */
export const ADMIN_RECORD_METHODS = ["upi_direct", "bank_transfer", "cash"] as const;
export type AdminRecordMethod = (typeof ADMIN_RECORD_METHODS)[number];
export const METHOD_LABEL: Record<PaymentMethod, string> = { upi_qr: "UPI QR (owner reported)", upi_direct: "UPI (recorded by admin)", bank_transfer: "Bank transfer", cash: "Cash" };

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
  method: PaymentMethod;
  /** 12-digit UPI reference (UTR); for a bank transfer or cash entered by an admin, the bank reference or receipt number. */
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
  /** Default `upi_qr`. */
  method?: PaymentMethod;
  /** Set when an admin records money already received: the payment is created approved, in one step. */
  approval?: Pick<PaymentDecision, "reviewedById" | "reviewedAt" | "reviewNote" | "periodStart" | "periodEnd">;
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
