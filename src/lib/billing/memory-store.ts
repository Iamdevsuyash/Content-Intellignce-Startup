import { randomUUID } from "node:crypto";
import { DuplicateReferenceError, type BillingStore } from "./store";
import type { PaymentCreate, PaymentDecision, PaymentRecord, PaymentStatus } from "./types";

/** In-process store for the demo workspace, database-less runs and tests. */
export class MemoryBillingStore implements BillingStore {
  private rows = new Map<string, PaymentRecord>();

  async createPayment(input: PaymentCreate): Promise<PaymentRecord> {
    if ([...this.rows.values()].some((r) => r.reference === input.reference)) throw new DuplicateReferenceError();
    const row: PaymentRecord = {
      id: randomUUID(),
      workspaceId: input.workspaceId,
      plan: input.plan,
      months: input.months,
      amountPaise: input.amountPaise,
      currency: "INR",
      method: "upi_qr",
      reference: input.reference,
      payerName: input.payerName,
      payerVpa: input.payerVpa,
      paidOn: input.paidOn.toISOString(),
      proofPath: input.proofPath,
      hasProof: Boolean(input.proofPath),
      status: "pending",
      submittedById: input.submittedById,
      reviewedById: null,
      reviewedAt: null,
      reviewNote: "",
      periodStart: null,
      periodEnd: null,
      createdAt: new Date().toISOString(),
    };
    this.rows.set(row.id, row);
    return { ...row };
  }

  async listPayments(workspaceId: string) {
    return this.sorted([...this.rows.values()].filter((r) => r.workspaceId === workspaceId));
  }

  async getPayment(workspaceId: string, paymentId: string) {
    const r = this.rows.get(paymentId);
    return r && r.workspaceId === workspaceId ? { ...r } : null;
  }

  async getPaymentById(paymentId: string) {
    const r = this.rows.get(paymentId);
    return r ? { ...r } : null;
  }

  async listPaymentsByStatus(status: PaymentStatus, limit: number) {
    return this.sorted([...this.rows.values()].filter((r) => r.status === status)).slice(0, limit);
  }

  async decidePayment(paymentId: string, d: PaymentDecision) {
    const r = this.rows.get(paymentId);
    if (!r || r.status !== "pending") return null;
    Object.assign(r, {
      status: d.status,
      reviewedById: d.reviewedById,
      reviewedAt: d.reviewedAt.toISOString(),
      reviewNote: d.reviewNote,
      periodStart: d.periodStart?.toISOString() ?? null,
      periodEnd: d.periodEnd?.toISOString() ?? null,
    });
    return { ...r };
  }

  async listBilledWorkspaceIds() {
    return [...new Set([...this.rows.values()].filter((r) => r.status === "approved").map((r) => r.workspaceId))];
  }

  private sorted(rows: PaymentRecord[]) {
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => ({ ...r }));
  }
}
