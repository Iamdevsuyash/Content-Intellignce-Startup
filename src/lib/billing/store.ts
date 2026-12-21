import type { PaymentCreate, PaymentDecision, PaymentRecord, PaymentStatus } from "./types";

/** The UPI reference was already used for another payment. */
export class DuplicateReferenceError extends Error {
  override readonly name = "DuplicateReferenceError";
  constructor() {
    super("This UPI reference (UTR) has already been submitted.");
  }
}

/**
 * By name, not `instanceof`: Next.js bundles pages and route handlers separately, so a store created in one
 * bundle (the in-memory one is shared through globalThis) throws a class the other bundle's copy doesn't match.
 */
export function isDuplicateReference(err: unknown): err is DuplicateReferenceError {
  return err instanceof Error && err.name === "DuplicateReferenceError";
}

/**
 * Persistence for plan payments, kept apart from the main Repository so the module can be added or
 * removed without touching it. Methods that take a `workspaceId` are scoped to it; the others are for
 * billing admins and the cron, which work across workspaces, and say so.
 */
export interface BillingStore {
  /** Throws DuplicateReferenceError when the reference exists. */
  createPayment(input: PaymentCreate): Promise<PaymentRecord>;
  listPayments(workspaceId: string): Promise<PaymentRecord[]>;
  getPayment(workspaceId: string, paymentId: string): Promise<PaymentRecord | null>;
  /** Across workspaces: for billing admins. */
  getPaymentById(paymentId: string): Promise<PaymentRecord | null>;
  /** Across workspaces, newest first: for billing admins. */
  listPaymentsByStatus(status: PaymentStatus, limit: number): Promise<PaymentRecord[]>;
  /**
   * Records an admin's decision only if the payment is still pending, atomically, so two admins (or a
   * double click) cannot approve it twice. Returns null when it was already decided.
   */
  decidePayment(paymentId: string, decision: PaymentDecision): Promise<PaymentRecord | null>;
  /** Across workspaces, newest first, every status: the admin's ledger and CSV. */
  listAllPayments(limit: number): Promise<PaymentRecord[]>;
  /** Across workspaces: every workspace with at least one approved payment, for the expiry cron. */
  listBilledWorkspaceIds(): Promise<string[]>;
}
