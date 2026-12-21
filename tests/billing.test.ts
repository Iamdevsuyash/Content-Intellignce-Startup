/** UPI QR plan payments: amounts, references, subscription periods, and the submit/approve flow. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { billingConfig, isBillingAdmin } from "../src/lib/billing/config";
import { MemoryBillingStore } from "../src/lib/billing/memory-store";
import { amountPaise, formatInr, normaliseReference, periodForApproval, subscriptionFrom, upiPayLink } from "../src/lib/billing/rules";
import { BillingError, decidePayment, submitPayment, syncAllWorkspacePlans, type BillingDeps } from "../src/lib/billing/service";
import type { Workspace, WorkspaceUpdate } from "../src/lib/types";

const DAY = 86_400_000;
const opts = { graceDays: 3, reminderDays: 5 };
const config = billingConfig({ BILLING_UPI_ID: "sitare@okbank", BILLING_ADMIN_EMAILS: "Admin@Example.com" });

function harness(start = new Date("2026-12-01T10:00:00Z")) {
  let now = start;
  const plans = new Map<string, string>([["ws1", "starter"], ["ws2", "starter"]]);
  const deps: BillingDeps = {
    store: new MemoryBillingStore(),
    config,
    now: () => now,
    workspaces: {
      async getWorkspace(id: string) {
        return plans.has(id) ? ({ id, plan: plans.get(id) } as Workspace) : null;
      },
      async updateWorkspace(id: string, data: WorkspaceUpdate) {
        plans.set(id, data.plan!);
        return { id, plan: data.plan } as Workspace;
      },
    },
  };
  return { deps, plans, advance: (days: number) => (now = new Date(now.getTime() + days * DAY)), day: () => now.toISOString().slice(0, 10) };
}

let utr = 100000000000;
const nextRef = () => String(++utr);

async function payAndApprove(h: ReturnType<typeof harness>, plan: "starter" | "growth" | "pro", months = 1, ws = "ws1") {
  const p = await submitPayment(h.deps, { workspaceId: ws, userId: "u1", plan, months, reference: nextRef(), payerName: "Asha Rao", paidOn: h.day() });
  return decidePayment(h.deps, { paymentId: p.id, adminId: "admin", decision: "approve" });
}

describe("billing rules", () => {
  it("accepts a 12-digit UTR with spaces and rejects anything else", () => {
    assert.equal(normaliseReference("4123 4567 8901"), "412345678901");
    assert.equal(normaliseReference("41234567890"), null);
    assert.equal(normaliseReference("T2312121212121212"), null);
  });

  it("prices in paise from the plan list price, months and GST", () => {
    assert.equal(amountPaise("starter", 1, 0), 99_900);
    assert.equal(amountPaise("growth", 3, 0), 749_700);
    assert.equal(amountPaise("starter", 1, 18), 117_882);
    assert.equal(formatInr(117_882), "₹1,178.82");
  });

  it("builds a UPI link with the exact amount", () => {
    const link = upiPayLink({ upiId: "sitare@okbank", payeeName: "Sitare", amountPaise: 99_900, note: "Sitare Starter ABC123" });
    assert.match(link, /^upi:\/\/pay\?pa=sitare%40okbank&pn=Sitare&am=999\.00&cu=INR&tn=Sitare\+Starter\+ABC123$/);
  });

  it("is active, then in grace, then lapsed", () => {
    const paid = [{ plan: "growth" as const, periodStart: "2026-12-01T00:00:00Z", periodEnd: "2027-01-01T00:00:00Z" }];
    assert.equal(subscriptionFrom([], new Date(), opts).status, "none");
    const mid = subscriptionFrom(paid, new Date("2026-12-10T00:00:00Z"), opts);
    assert.deepEqual([mid.status, mid.plan, mid.renewalDue], ["active", "growth", false]);
    assert.equal(subscriptionFrom(paid, new Date("2026-12-28T00:00:00Z"), opts).renewalDue, true);
    assert.equal(subscriptionFrom(paid, new Date("2027-01-02T00:00:00Z"), opts).status, "grace");
    assert.equal(subscriptionFrom(paid, new Date("2027-01-05T00:00:00Z"), opts).status, "lapsed");
  });

  it("continues a renewal from the current end and credits unused time on a plan switch", () => {
    const at = new Date("2026-12-16T00:00:00Z");
    const current = subscriptionFrom([{ plan: "growth", periodStart: "2026-12-01T00:00:00Z", periodEnd: "2026-12-31T00:00:00Z" }], at, opts);
    const renewal = periodForApproval({ plan: "growth", months: 1, approvedAt: at, current });
    assert.equal(renewal.start.toISOString(), "2026-12-31T00:00:00.000Z");
    assert.equal(renewal.end.toISOString(), "2027-01-31T00:00:00.000Z");
    const upgrade = periodForApproval({ plan: "pro", months: 1, approvedAt: at, current });
    assert.equal(upgrade.start.toISOString(), at.toISOString());
    // 15 unused Growth days at 2499 are worth 7.497 Pro days at 4999.
    const creditDays = (upgrade.end.getTime() - new Date("2027-01-16T00:00:00Z").getTime()) / DAY;
    assert.ok(Math.abs(creditDays - (15 * 2499) / 4999) < 1e-6);
  });
});

describe("billing config", () => {
  it("is ready only with somewhere to pay and someone to approve", () => {
    assert.equal(config.ready, true);
    assert.equal(billingConfig({ BILLING_UPI_ID: "a@b" }).ready, false);
    assert.equal(billingConfig({ BILLING_ADMIN_EMAILS: "a@b.c" }).ready, false);
    assert.equal(billingConfig({ BILLING_UPI_QR_IMAGE: "/billing/upi-qr.png", BILLING_ADMIN_EMAILS: "a@b.c" }).ready, true);
  });

  it("keeps the QR image to same-site paths and https URLs", () => {
    assert.equal(billingConfig({ BILLING_UPI_QR_IMAGE: "javascript:alert(1)" }).qrImage, "");
    assert.equal(billingConfig({ BILLING_UPI_QR_IMAGE: "//evil.example/x.png" }).qrImage, "");
    assert.equal(billingConfig({ BILLING_UPI_QR_IMAGE: "/../secret" }).qrImage, "");
    assert.equal(billingConfig({ BILLING_UPI_QR_IMAGE: "https://cdn.example/qr.png" }).qrImage, "https://cdn.example/qr.png");
  });

  it("matches admins by email, case-insensitively", () => {
    assert.equal(isBillingAdmin({ email: "admin@example.com" }, config.admins), true);
    assert.equal(isBillingAdmin({ email: "owner@example.com" }, config.admins), false);
    assert.equal(isBillingAdmin(null, config.admins), false);
  });
});

describe("billing flow", () => {
  it("keeps a submitted payment pending and the plan unchanged until an admin approves it", async () => {
    const h = harness();
    const p = await submitPayment(h.deps, { workspaceId: "ws1", userId: "u1", plan: "pro", months: 1, reference: nextRef(), payerName: "Asha", paidOn: h.day() });
    assert.equal(p.status, "pending");
    assert.equal(p.amountPaise, 499_900, "the server sets the amount");
    assert.equal(h.plans.get("ws1"), "starter");
    const { payment, subscription } = await decidePayment(h.deps, { paymentId: p.id, adminId: "admin", decision: "approve" });
    assert.equal(payment.status, "approved");
    assert.equal(subscription?.status, "active");
    assert.equal(h.plans.get("ws1"), "pro");
  });

  it("refuses bad input, a second pending payment and a reused UTR", async () => {
    const h = harness();
    const base = { workspaceId: "ws1", userId: "u1", plan: "growth" as const, months: 1, payerName: "Asha", paidOn: h.day() };
    await assert.rejects(submitPayment(h.deps, { ...base, reference: "123" }), /12-digit/);
    await assert.rejects(submitPayment(h.deps, { ...base, reference: nextRef(), months: 2 }), /1, 3 or 12/);
    await assert.rejects(submitPayment(h.deps, { ...base, reference: nextRef(), paidOn: "2027-06-01" }), /future/);
    await assert.rejects(submitPayment(h.deps, { ...base, reference: nextRef(), payerVpa: "not a vpa" }), /UPI id/);
    const ref = nextRef();
    await submitPayment(h.deps, { ...base, reference: ref });
    await assert.rejects(submitPayment(h.deps, { ...base, reference: nextRef() }), (e) => e instanceof BillingError && e.status === 409);
    await assert.rejects(submitPayment(h.deps, { ...base, workspaceId: "ws2", reference: ref }), /already been submitted/);
  });

  it("answers 409 for a reused UTR even when the store's error class comes from another bundle", async () => {
    const h = harness();
    const foreign = new Error("This UPI reference (UTR) has already been submitted.");
    foreign.name = "DuplicateReferenceError"; // what a copy of the class from a separately bundled module looks like
    h.deps.store.createPayment = async () => {
      throw foreign;
    };
    await assert.rejects(
      submitPayment(h.deps, { workspaceId: "ws1", userId: "u1", plan: "growth", months: 1, reference: nextRef(), payerName: "Asha", paidOn: h.day() }),
      (e) => e instanceof BillingError && e.status === 409,
    );
  });

  it("does not take payments when billing is not set up", async () => {
    const h = harness();
    h.deps.config = billingConfig({});
    await assert.rejects(submitPayment(h.deps, { workspaceId: "ws1", userId: "u1", plan: "growth", months: 1, reference: nextRef(), payerName: "Asha", paidOn: h.day() }), (e) => e instanceof BillingError && e.status === 503);
  });

  it("approves once only, and a rejection needs a reason and changes nothing", async () => {
    const h = harness();
    const p = await submitPayment(h.deps, { workspaceId: "ws1", userId: "u1", plan: "growth", months: 1, reference: nextRef(), payerName: "Asha", paidOn: h.day() });
    await assert.rejects(decidePayment(h.deps, { paymentId: p.id, adminId: "admin", decision: "reject" }), /why/);
    const rejected = await decidePayment(h.deps, { paymentId: p.id, adminId: "admin", decision: "reject", note: "Not in statement" });
    assert.equal(rejected.payment.status, "rejected");
    assert.equal(h.plans.get("ws1"), "starter");
    await assert.rejects(decidePayment(h.deps, { paymentId: p.id, adminId: "admin", decision: "approve" }), /already rejected/);
  });

  it("renews month after month, then falls back to the default plan when the owner stops paying", async () => {
    const h = harness();
    await payAndApprove(h, "growth");
    h.advance(27);
    const renewed = await payAndApprove(h, "growth");
    assert.equal(renewed.payment.periodStart, "2027-01-01T10:00:00.000Z", "the renewal starts where the first month ends");
    h.advance(20);
    assert.deepEqual(await syncAllWorkspacePlans(h.deps), { checked: 1, changed: 0 });
    assert.equal(h.plans.get("ws1"), "growth");
    h.advance(20); // past the second month and the grace days
    assert.deepEqual(await syncAllWorkspacePlans(h.deps), { checked: 1, changed: 1 });
    assert.equal(h.plans.get("ws1"), "starter");
  });

  it("leaves workspaces that never paid alone", async () => {
    const h = harness();
    h.plans.set("ws2", "pro");
    await payAndApprove(h, "growth");
    h.advance(60);
    await syncAllWorkspacePlans(h.deps);
    assert.equal(h.plans.get("ws2"), "pro");
  });
});
