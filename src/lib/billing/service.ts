/**
 * Plan payments by UPI QR. The flow:
 *
 * 1. The owner pays the shown amount to Sitare's UPI QR/id, then submits the UTR (and optionally a
 *    screenshot). The payment is saved as `pending`; nothing changes yet.
 * 2. A billing admin finds the UTR in the bank statement and approves it (or rejects it with a reason).
 * 3. On approval the payment gets its period (renewals continue from the current end) and the workspace's
 *    plan is set from the subscription. A daily cron moves lapsed workspaces back to the default plan.
 *
 * A static QR gives no confirmation and cannot debit automatically, so "recurring" here means the owner
 * is reminded to pay again before each period ends. An auto-debit (UPI AutoPay / a gateway) would replace
 * steps 1-2 with a webhook and reuse step 3.
 */
import { randomUUID } from "node:crypto";
import { normalizePlan, type PlanId } from "@/lib/plans";
import type { Workspace, WorkspaceUpdate } from "@/lib/types";
import type { StorageBackend } from "@/lib/storage";
import { FILE_EXTENSIONS, UploadError, validateImageUpload } from "@/lib/assets/upload";
import type { BillingConfig } from "./config";
import { amountPaise, normaliseReference, periodForApproval, subscriptionFrom, VPA_PATTERN } from "./rules";
import { isDuplicateReference, type BillingStore } from "./store";
import { ADMIN_RECORD_METHODS, BILLING_MONTH_OPTIONS, type AdminRecordMethod, type Payment, type PaymentRecord, type Subscription } from "./types";

export class BillingError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

export interface BillingDeps {
  store: BillingStore;
  workspaces: {
    getWorkspace(id: string): Promise<Workspace | null>;
    updateWorkspace(id: string, data: WorkspaceUpdate): Promise<Workspace>;
  };
  config: BillingConfig;
  /** Needed only to store payment screenshots. */
  storage?: StorageBackend;
  now?: () => Date;
}

/** The plan a workspace falls back to when it has never paid or its subscription lapsed. */
export const DEFAULT_PLAN: PlanId = "starter";
const DAY_MS = 86_400_000;

const nowOf = (deps: BillingDeps) => (deps.now ? deps.now() : new Date());

/** Strips the storage key: what a browser may see. */
export function toPublicPayment(p: PaymentRecord): Payment {
  const { proofPath: _omit, ...rest } = p;
  void _omit;
  return rest;
}

export async function getSubscription(deps: BillingDeps, workspaceId: string): Promise<Subscription> {
  const approved = (await deps.store.listPayments(workspaceId)).filter((p) => p.status === "approved");
  return subscriptionFrom(approved, nowOf(deps), deps.config);
}

/**
 * Sets the workspace's plan from its subscription: the paid plan while active or in grace, the default
 * once lapsed. A workspace that never paid is left alone, so plans set before billing existed are kept.
 */
export async function syncWorkspacePlan(deps: BillingDeps, workspaceId: string): Promise<{ subscription: Subscription; changed: boolean }> {
  const subscription = await getSubscription(deps, workspaceId);
  if (subscription.status === "none" || !subscription.plan) return { subscription, changed: false };
  const target = subscription.status === "lapsed" ? DEFAULT_PLAN : subscription.plan;
  const ws = await deps.workspaces.getWorkspace(workspaceId);
  if (!ws || normalizePlan(ws.plan) === target) return { subscription, changed: false };
  await deps.workspaces.updateWorkspace(workspaceId, { plan: target });
  return { subscription, changed: true };
}

export interface SubmitPaymentInput {
  workspaceId: string;
  userId: string | null;
  plan: PlanId;
  months: number;
  reference: string;
  payerName: string;
  payerVpa?: string;
  /** yyyy-mm-dd, the day the owner paid. */
  paidOn: string;
  /** Screenshot bytes, optional. */
  proof?: Uint8Array | null;
}

/** Validates and records a payment as pending. Nothing about the plan changes until an admin approves it. */
export async function submitPayment(deps: BillingDeps, input: SubmitPaymentInput): Promise<Payment> {
  const { config, store } = deps;
  if (!config.ready) throw new BillingError("Online payment is not set up yet. Please contact us to change your plan.", 503);
  if (!(BILLING_MONTH_OPTIONS as readonly number[]).includes(input.months)) throw new BillingError("Choose 1, 3 or 12 months.");

  const reference = normaliseReference(input.reference);
  if (!reference) throw new BillingError("Enter the 12-digit UPI reference (UTR) from your payment app.");

  const payerName = input.payerName.trim().replace(/\s+/g, " ");
  if (payerName.length < 2 || payerName.length > 80) throw new BillingError("Enter the name the payment was made from.");

  const payerVpa = (input.payerVpa ?? "").trim();
  if (payerVpa && !VPA_PATTERN.test(payerVpa)) throw new BillingError("That UPI id doesn't look right (it is like name@bank). You can leave it empty.");

  const paidOn = parseDay(input.paidOn);
  const now = nowOf(deps);
  if (!paidOn) throw new BillingError("Enter the date you paid.");
  // A day of slack for time zones; older than a month is not a payment for this period.
  if (paidOn.getTime() > now.getTime() + DAY_MS) throw new BillingError("The payment date can't be in the future.");
  if (paidOn.getTime() < now.getTime() - 31 * DAY_MS) throw new BillingError("That payment is more than a month old. Please contact us.");

  const existing = await store.listPayments(input.workspaceId);
  if (existing.some((p) => p.status === "pending")) {
    throw new BillingError("A payment is already waiting for confirmation. We'll confirm it shortly; you can submit again after that.", 409);
  }

  let proofPath: string | null = null;
  if (input.proof && input.proof.length > 0) {
    if (!deps.storage) throw new BillingError("Screenshots can't be stored right now. Submit without one.", 503);
    let mime;
    try {
      mime = validateImageUpload(input.proof).mimeType;
    } catch (err) {
      if (err instanceof UploadError) throw new BillingError(err.message);
      throw err;
    }
    proofPath = `billing/${input.workspaceId}/${randomUUID()}.${FILE_EXTENSIONS[mime]}`;
    await deps.storage.put(proofPath, input.proof, mime);
  }

  try {
    const created = await store.createPayment({
      workspaceId: input.workspaceId,
      plan: input.plan,
      months: input.months,
      amountPaise: amountPaise(input.plan, input.months, config.gstPercent),
      reference,
      payerName,
      payerVpa,
      paidOn,
      proofPath,
      submittedById: input.userId,
    });
    return toPublicPayment(created);
  } catch (err) {
    if (proofPath) await deps.storage?.delete(proofPath).catch(() => undefined);
    if (isDuplicateReference(err)) throw new BillingError(err.message, 409);
    throw err;
  }
}

export interface DecideInput {
  paymentId: string;
  adminId: string;
  decision: "approve" | "reject";
  note?: string;
}

/** An admin's decision. Approval gives the payment its period and updates the workspace's plan. */
export async function decidePayment(deps: BillingDeps, input: DecideInput): Promise<{ payment: Payment; subscription: Subscription | null }> {
  const payment = await deps.store.getPaymentById(input.paymentId);
  if (!payment) throw new BillingError("Payment not found", 404);
  if (payment.status !== "pending") throw new BillingError(`This payment was already ${payment.status}.`, 409);
  const note = (input.note ?? "").trim().slice(0, 500);
  const at = nowOf(deps);

  if (input.decision === "reject") {
    if (note.length < 3) throw new BillingError("Say why it is rejected; the business sees this.");
    const decided = await deps.store.decidePayment(payment.id, { status: "rejected", reviewedById: input.adminId, reviewedAt: at, reviewNote: note, periodStart: null, periodEnd: null });
    if (!decided) throw new BillingError("This payment was already decided.", 409);
    return { payment: toPublicPayment(decided), subscription: null };
  }

  const current = await getSubscription(deps, payment.workspaceId);
  const period = periodForApproval({ plan: payment.plan, months: payment.months, approvedAt: at, current });
  const decided = await deps.store.decidePayment(payment.id, {
    status: "approved",
    reviewedById: input.adminId,
    reviewedAt: at,
    reviewNote: note,
    periodStart: period.start,
    periodEnd: period.end,
  });
  if (!decided) throw new BillingError("This payment was already decided.", 409);
  const { subscription } = await syncWorkspacePlan(deps, payment.workspaceId);
  return { payment: toPublicPayment(decided), subscription };
}

/** Largest single payment an admin can record, in rupees: a typo guard (an extra zero), not a business rule. */
export const MAX_RECORDED_INR = 500_000;
export const MAX_RECORDED_MONTHS = 12;

export interface RecordReceivedInput {
  workspaceId: string;
  adminId: string;
  plan: PlanId;
  months: number;
  method: AdminRecordMethod;
  /** Rupees actually received (GST included), whole rupees. */
  amountInr: number;
  /** UTR for UPI (12 digits); bank reference or receipt number for a bank transfer or cash. */
  reference: string;
  payerName: string;
  /** yyyy-mm-dd, the day the money arrived. */
  paidOn: string;
  note?: string;
}

/**
 * A billing admin records money that reached Sitare outside the owner's QR flow (a UPI payment made to the
 * admin, a bank transfer, cash). The admin is the one who saw the money, so the payment is created approved,
 * with the same period rules as an approval, and the workspace plan is synced. The amount is what the admin
 * typed (it can differ from the list price), unlike a QR payment whose amount the server fixes.
 */
export async function recordReceivedPayment(deps: BillingDeps, input: RecordReceivedInput): Promise<{ payment: Payment; subscription: Subscription }> {
  if (!(ADMIN_RECORD_METHODS as readonly string[]).includes(input.method)) throw new BillingError("Choose how the money was received.");
  if (!Number.isInteger(input.months) || input.months < 1 || input.months > MAX_RECORDED_MONTHS) throw new BillingError(`Months must be between 1 and ${MAX_RECORDED_MONTHS}.`);
  if (!Number.isInteger(input.amountInr) || input.amountInr < 1) throw new BillingError("Enter the amount received in whole rupees.");
  if (input.amountInr > MAX_RECORDED_INR) throw new BillingError("That amount looks too large. Check for an extra zero.");

  const reference = input.method === "upi_direct" ? normaliseReference(input.reference) : input.reference.trim().replace(/\s+/g, " ");
  if (!reference) throw new BillingError(input.method === "upi_direct" ? "Enter the 12-digit UPI reference (UTR)." : "Enter the bank reference or receipt number.");
  if (reference.length > 40) throw new BillingError("The reference is too long (40 characters at most).");

  const payerName = input.payerName.trim().replace(/\s+/g, " ");
  if (payerName.length < 2 || payerName.length > 80) throw new BillingError("Enter who paid.");

  const paidOn = parseDay(input.paidOn);
  const now = nowOf(deps);
  if (!paidOn) throw new BillingError("Enter the date the money arrived.");
  if (paidOn.getTime() > now.getTime() + DAY_MS) throw new BillingError("The date can't be in the future.");
  if (paidOn.getTime() < now.getTime() - 400 * DAY_MS) throw new BillingError("That date is over a year ago. Check it.");

  const ws = await deps.workspaces.getWorkspace(input.workspaceId);
  if (!ws) throw new BillingError("That business does not exist.", 404);

  const current = await getSubscription(deps, input.workspaceId);
  const period = periodForApproval({ plan: input.plan, months: input.months, approvedAt: paidOn, current });
  try {
    const created = await deps.store.createPayment({
      workspaceId: input.workspaceId,
      plan: input.plan,
      months: input.months,
      amountPaise: input.amountInr * 100,
      reference,
      payerName,
      payerVpa: "",
      paidOn,
      proofPath: null,
      submittedById: input.adminId,
      method: input.method,
      approval: { reviewedById: input.adminId, reviewedAt: now, reviewNote: (input.note ?? "").trim().slice(0, 500), periodStart: period.start, periodEnd: period.end },
    });
    const { subscription } = await syncWorkspacePlan(deps, input.workspaceId);
    return { payment: toPublicPayment(created), subscription };
  } catch (err) {
    if (isDuplicateReference(err)) throw new BillingError("That reference is already recorded.", 409);
    throw err;
  }
}

/** For the daily cron: brings every billed workspace's plan in line with its subscription. */
export async function syncAllWorkspacePlans(deps: BillingDeps): Promise<{ checked: number; changed: number }> {
  const ids = await deps.store.listBilledWorkspaceIds();
  let changed = 0;
  for (const id of ids) {
    if ((await syncWorkspacePlan(deps, id)).changed) changed++;
  }
  return { checked: ids.length, changed };
}

function parseDay(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCDate() === Number(m[3]) ? d : null;
}
