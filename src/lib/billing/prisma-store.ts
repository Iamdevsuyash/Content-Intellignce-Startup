import { Prisma, type Payment as PaymentRow, type PrismaClient } from "@prisma/client";
import { normalizePlan } from "@/lib/plans";
import { DuplicateReferenceError, type BillingStore } from "./store";
import { PAYMENT_METHODS, PAYMENT_STATUSES, type PaymentCreate, type PaymentDecision, type PaymentMethod, type PaymentRecord, type PaymentStatus } from "./types";

function toRecord(r: PaymentRow): PaymentRecord {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    plan: normalizePlan(r.plan),
    months: r.months,
    amountPaise: r.amountPaise,
    currency: "INR",
    method: (PAYMENT_METHODS as readonly string[]).includes(r.method) ? (r.method as PaymentMethod) : "upi_qr",
    reference: r.reference,
    payerName: r.payerName,
    payerVpa: r.payerVpa,
    paidOn: r.paidOn.toISOString(),
    proofPath: r.proofPath,
    hasProof: Boolean(r.proofPath),
    status: (PAYMENT_STATUSES as readonly string[]).includes(r.status) ? (r.status as PaymentStatus) : "pending",
    submittedById: r.submittedById,
    reviewedById: r.reviewedById,
    reviewedAt: r.reviewedAt?.toISOString() ?? null,
    reviewNote: r.reviewNote,
    periodStart: r.periodStart?.toISOString() ?? null,
    periodEnd: r.periodEnd?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

export class PrismaBillingStore implements BillingStore {
  constructor(private readonly db: PrismaClient) {}

  async createPayment(input: PaymentCreate) {
    const { method, approval, ...fields } = input;
    try {
      return toRecord(
        await this.db.payment.create({
          data: {
            ...fields,
            currency: "INR",
            method: method ?? "upi_qr",
            status: approval ? "approved" : "pending",
            ...(approval ? { reviewedById: approval.reviewedById, reviewedAt: approval.reviewedAt, reviewNote: approval.reviewNote, periodStart: approval.periodStart, periodEnd: approval.periodEnd } : {}),
          },
        }),
      );
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new DuplicateReferenceError();
      throw err;
    }
  }

  async listPayments(workspaceId: string) {
    return (await this.db.payment.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" } })).map(toRecord);
  }

  async getPayment(workspaceId: string, paymentId: string) {
    const r = await this.db.payment.findFirst({ where: { id: paymentId, workspaceId } });
    return r ? toRecord(r) : null;
  }

  async getPaymentById(paymentId: string) {
    const r = await this.db.payment.findUnique({ where: { id: paymentId } });
    return r ? toRecord(r) : null;
  }

  async listPaymentsByStatus(status: PaymentStatus, limit: number) {
    return (await this.db.payment.findMany({ where: { status }, orderBy: { createdAt: "desc" }, take: limit })).map(toRecord);
  }

  async decidePayment(paymentId: string, d: PaymentDecision) {
    // Conditional update: only a pending row changes, so a second approval of the same payment does nothing.
    const { count } = await this.db.payment.updateMany({
      where: { id: paymentId, status: "pending" },
      data: { status: d.status, reviewedById: d.reviewedById, reviewedAt: d.reviewedAt, reviewNote: d.reviewNote, periodStart: d.periodStart, periodEnd: d.periodEnd },
    });
    return count === 1 ? this.getPaymentById(paymentId) : null;
  }

  async listAllPayments(limit: number) {
    return (await this.db.payment.findMany({ orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }], take: limit })).map(toRecord);
  }

  async listBilledWorkspaceIds() {
    const rows = await this.db.payment.findMany({ where: { status: "approved" }, select: { workspaceId: true }, distinct: ["workspaceId"] });
    return rows.map((r) => r.workspaceId);
  }
}
