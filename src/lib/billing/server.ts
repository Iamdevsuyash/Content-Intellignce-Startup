import "server-only";
import { ApiError, fail } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { getRepository } from "@/lib/data";
import { FEATURES } from "@/lib/features";
import { getStorage, type StorageBackend } from "@/lib/storage";
import type { User } from "@/lib/types";
import { billingConfig, isBillingAdmin } from "./config";
import { getBillingStore, getBillingStoreForSystem } from "./index";
import { amountPaise, paymentNote, upiPayLink } from "./rules";
import { BillingError, syncWorkspacePlan, toPublicPayment, type BillingDeps } from "./service";
import { BILLING_MONTH_OPTIONS, type Payment, type Subscription } from "./types";
import { PLAN_IDS, type PlanId } from "@/lib/plans";

/** Billing exists only with both the plan page (`plans`) and payments (`billing`) switched on. */
export function billingEnabled(): boolean {
  return FEATURES.plans && FEATURES.billing;
}

/** Service dependencies. Pass a workspace id for owner-facing calls, none for admin and cron calls. */
export async function billingDeps(workspaceId?: string): Promise<BillingDeps> {
  let storage: StorageBackend | undefined;
  try {
    storage = await getStorage();
  } catch (err) {
    console.error("[sitare/billing] storage unavailable; screenshots disabled:", err instanceof Error ? err.message : err);
  }
  return {
    store: workspaceId ? await getBillingStore(workspaceId) : await getBillingStoreForSystem(),
    workspaces: await getRepository(),
    config: billingConfig(),
    storage,
  };
}

/** The signed-in billing admin, or null. Callers answer 404 so the admin screens are not revealed. */
export async function getBillingAdmin(): Promise<User | null> {
  const user = await getCurrentUser();
  return isBillingAdmin(user) ? user : null;
}

export async function requireBillingAdmin(): Promise<User> {
  if (!billingEnabled()) throw new ApiError("Not found", 404);
  const admin = await getBillingAdmin();
  if (!admin) throw new ApiError("Not found", 404);
  return admin;
}

/** `fail` from lib/api, with BillingError mapped to its status. */
export function billingFail(err: unknown) {
  return fail(err instanceof BillingError ? new ApiError(err.message, err.status) : err);
}

export interface BillingOverview {
  subscription: Subscription;
  payments: Payment[];
  payTo: { ready: boolean; upiId: string; payeeName: string; qrImage: string; gstPercent: number; graceDays: number };
  prices: { plan: PlanId; note: string; options: { months: number; amountPaise: number; upiLink: string | null }[] }[];
}

/** What the plan page shows: the subscription (plan synced first), payments, and what and where to pay. */
export async function loadBillingOverview(workspaceId: string): Promise<BillingOverview> {
  const deps = await billingDeps(workspaceId);
  const { subscription } = await syncWorkspacePlan(deps, workspaceId);
  const payments = (await deps.store.listPayments(workspaceId)).map(toPublicPayment);
  const { config } = deps;
  const prices = PLAN_IDS.map((plan) => {
    const note = paymentNote(workspaceId, plan);
    return {
      plan,
      note,
      options: BILLING_MONTH_OPTIONS.map((months) => {
        const paise = amountPaise(plan, months, config.gstPercent);
        return { months, amountPaise: paise, upiLink: config.upiId ? upiPayLink({ upiId: config.upiId, payeeName: config.payeeName, amountPaise: paise, note }) : null };
      }),
    };
  });
  return {
    subscription,
    payments,
    payTo: { ready: config.ready, upiId: config.upiId, payeeName: config.payeeName, qrImage: config.qrImage, gstPercent: config.gstPercent, graceDays: config.graceDays },
    prices,
  };
}
