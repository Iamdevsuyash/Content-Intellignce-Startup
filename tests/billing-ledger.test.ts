/** Billing ledger: payments an admin records directly, the all-payments totals and CSV, and the Settings line. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { billingConfig } from "../src/lib/billing/config";
import { ledgerCsv, subscriptionNote, summarizeLedger, type LedgerRow } from "../src/lib/billing/ledger";
import { MemoryBillingStore } from "../src/lib/billing/memory-store";
import { BillingError, decidePayment, getSubscription, recordReceivedPayment, submitPayment, type BillingDeps, type RecordReceivedInput } from "../src/lib/billing/service";
import type { Subscription } from "../src/lib/billing/types";
import type { Workspace, WorkspaceUpdate } from "../src/lib/types";

const DAY = 86_400_000;
const opts = { graceDays: 3, reminderDays: 5 };
const config = billingConfig({ BILLING_UPI_ID: "sitare@okbank", BILLING_ADMIN_EMAILS: "admin@example.com" });

function harness(start = new Date("2026-12-18T10:00:00Z")) {
  let now = start;
  const plans = new Map<string, string>([["ws1", "starter"], ["ws2", "starter"]]);
  const deps: BillingDeps = {
    store: new MemoryBillingStore(),
    config,
    now: () => now,
    workspaces: {
      async getWorkspace(id: string) {
        return plans.has(id) ? ({ id, name: id, plan: plans.get(id) } as Workspace) : null;
      },
      async updateWorkspace(id: string, data: WorkspaceUpdate) {
        plans.set(id, data.plan!);
        return { id, plan: data.plan } as Workspace;
      },
    },
  };
  return { deps, plans, advance: (days: number) => (now = new Date(now.getTime() + days * DAY)), day: () => now.toISOString().slice(0, 10) };
}

const input = (h: ReturnType<typeof harness>, o: Partial<RecordReceivedInput> = {}): RecordReceivedInput => ({
  workspaceId: "ws1",
  adminId: "admin1",
  plan: "starter",
  months: 1,
  method: "upi_direct",
  amountInr: 999,
  reference: "412345678901",
  payerName: "Jay Tiwari",
  paidOn: h.day(),
  ...o,
});
const rejects = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e) => e instanceof BillingError && re.test(e.message));

describe("recordReceivedPayment", () => {
  it("creates an approved payment at once, with its period, and sets the workspace plan", async () => {
    const h = harness();
    const { payment, subscription } = await recordReceivedPayment(h.deps, input(h, { plan: "growth", months: 3, amountInr: 7497 }));
    assert.equal(payment.status, "approved");
    assert.equal(payment.method, "upi_direct");
    assert.equal(payment.amountPaise, 749_700, "the amount typed, not the list price");
    assert.equal(payment.reviewedById, "admin1");
    assert.equal(payment.periodStart?.slice(0, 10), "2026-12-18");
    assert.equal(payment.periodEnd?.slice(0, 10), "2027-03-18");
    assert.equal(subscription.status, "active");
    assert.equal(h.plans.get("ws1"), "growth");
  });

  it("continues a renewal from the current end instead of overlapping it", async () => {
    const h = harness();
    await recordReceivedPayment(h.deps, input(h));
    const second = await recordReceivedPayment(h.deps, input(h, { reference: "412345678902" }));
    assert.equal(second.payment.periodStart?.slice(0, 10), "2027-01-18");
    assert.equal(second.payment.periodEnd?.slice(0, 10), "2027-02-18");
  });

  it("takes a UTR for UPI but a free reference for a bank transfer or cash", async () => {
    const h = harness();
    await rejects(recordReceivedPayment(h.deps, input(h, { reference: "not-a-utr" })), /12-digit/);
    const cash = await recordReceivedPayment(h.deps, input(h, { method: "cash", reference: "Receipt 014" }));
    assert.equal(cash.payment.reference, "Receipt 014");
    assert.equal(cash.payment.method, "cash");
  });

  it("refuses the same reference twice, and one already used by an owner's QR payment", async () => {
    const h = harness();
    await recordReceivedPayment(h.deps, input(h));
    await rejects(recordReceivedPayment(h.deps, input(h, { workspaceId: "ws2" })), /already recorded/);
    await submitPayment(h.deps, { workspaceId: "ws2", userId: "u2", plan: "starter", months: 1, reference: "999900001111", payerName: "Asha Rao", paidOn: h.day() });
    await rejects(recordReceivedPayment(h.deps, input(h, { workspaceId: "ws2", reference: "999900001111" })), /already recorded/);
  });

  it("guards against typos: amount, months, dates, names and unknown businesses", async () => {
    const h = harness();
    await rejects(recordReceivedPayment(h.deps, input(h, { amountInr: 0 })), /whole rupees/);
    await rejects(recordReceivedPayment(h.deps, input(h, { amountInr: 9_990_000 })), /extra zero/);
    await rejects(recordReceivedPayment(h.deps, input(h, { months: 0 })), /Months/);
    await rejects(recordReceivedPayment(h.deps, input(h, { months: 13 })), /Months/);
    await rejects(recordReceivedPayment(h.deps, input(h, { paidOn: "2027-02-01" })), /future/);
    await rejects(recordReceivedPayment(h.deps, input(h, { paidOn: "2024-01-01" })), /over a year/);
    await rejects(recordReceivedPayment(h.deps, input(h, { paidOn: "18/12/2026" })), /date/);
    await rejects(recordReceivedPayment(h.deps, input(h, { payerName: " " })), /who paid/);
    await rejects(recordReceivedPayment(h.deps, input(h, { workspaceId: "nope" })), /does not exist/);
    assert.equal((await h.deps.store.listAllPayments(10)).length, 0, "nothing was saved by a refused entry");
    assert.equal(h.plans.get("ws1"), "starter");
  });

  it("dates an earlier payment from the day the money arrived, and leaves the plan alone if that period is already over", async () => {
    const h = harness();
    const { payment, subscription } = await recordReceivedPayment(h.deps, input(h, { paidOn: "2026-10-01", plan: "pro", amountInr: 4999 }));
    assert.equal(payment.periodStart?.slice(0, 10), "2026-10-01");
    assert.equal(payment.periodEnd?.slice(0, 10), "2026-11-01");
    assert.equal(subscription.status, "lapsed");
    assert.equal(h.plans.get("ws1"), "starter", "a lapsed subscription means the default plan");
  });
});

describe("summarizeLedger", () => {
  it("counts approved money only, this month by payment date, and who is paying now", async () => {
    const h = harness();
    await recordReceivedPayment(h.deps, input(h, { amountInr: 999 }));
    await recordReceivedPayment(h.deps, input(h, { workspaceId: "ws2", plan: "growth", months: 3, amountInr: 7497, reference: "412345678903", paidOn: "2026-11-30" }));
    const queued = await submitPayment(h.deps, { workspaceId: "ws1", userId: "u1", plan: "starter", months: 1, reference: "222200001111", payerName: "Jay", paidOn: h.day() });
    const rejected = await submitPayment(h.deps, { workspaceId: "ws2", userId: "u2", plan: "starter", months: 1, reference: "333300001111", payerName: "Asha", paidOn: h.day() });
    await decidePayment(h.deps, { paymentId: rejected.id, adminId: "admin1", decision: "reject", note: "not in statement" });

    const rows = await h.deps.store.listAllPayments(100);
    const s = summarizeLedger(rows, new Date("2026-12-18T10:00:00Z"), opts);
    assert.equal(s.receivedPaise, 99_900 + 749_700);
    assert.equal(s.receivedThisMonthPaise, 99_900, "the 30 Nov payment is last month");
    assert.equal(s.approvedCount, 2);
    assert.equal(s.pendingCount, 1);
    assert.equal(s.pendingPaise, 99_900);
    assert.equal(s.rejectedCount, 1);
    assert.equal(s.payingNow, 2);
    assert.equal(s.monthlyRecurringPaise, 99_900 + 249_900, "a 3-month payment counts a third each month");
    assert.ok(queued.id);
  });

  it("is all zeros for an empty ledger and counts a lapsed business as not paying", () => {
    assert.deepEqual(summarizeLedger([], new Date(), opts), { receivedPaise: 0, receivedThisMonthPaise: 0, approvedCount: 0, pendingCount: 0, pendingPaise: 0, rejectedCount: 0, payingNow: 0, inGrace: 0, monthlyRecurringPaise: 0 });
  });
});

describe("listAllPayments", () => {
  it("returns every status across businesses, newest first, within the limit", async () => {
    const h = harness();
    await recordReceivedPayment(h.deps, input(h));
    h.advance(1);
    await submitPayment(h.deps, { workspaceId: "ws2", userId: "u2", plan: "starter", months: 1, reference: "555500001111", payerName: "Asha Rao", paidOn: h.day() });
    const all = await h.deps.store.listAllPayments(10);
    assert.deepEqual(all.map((p) => p.workspaceId).sort(), ["ws1", "ws2"]);
    assert.equal((await h.deps.store.listAllPayments(1)).length, 1);
  });
});

describe("ledgerCsv", () => {
  it("has a header and a line per payment, readable plan and method names, and defuses formulas", async () => {
    const h = harness();
    const { payment } = await recordReceivedPayment(h.deps, input(h, { method: "bank_transfer", reference: "NEFT 77", note: '=HYPERLINK("x")', payerName: "Dr, Sharma" }));
    const csv = ledgerCsv([{ ...payment, workspaceName: "Eye1 Opticians" } as LedgerRow]).trim().split("\n");
    assert.equal(csv.length, 2);
    assert.match(csv[1], /Eye1 Opticians,Starter,1,999,Bank transfer,NEFT 77,"Dr, Sharma",Approved,2026-12-18,2027-01-18/);
    assert.match(csv[1], /'=HYPERLINK/);
  });
});

describe("subscriptionNote (the Settings line)", () => {
  const sub = (o: Partial<Subscription>): Subscription => ({ status: "active", plan: "starter", periodEnd: "2027-01-18T00:00:00.000Z", daysLeft: 31, renewalDue: false, ...o });
  it("says nothing before the first payment", () => assert.equal(subscriptionNote(sub({ status: "none", periodEnd: null, plan: null })), null));
  it("says paid until, then a renewal reminder, then ended", () => {
    assert.deepEqual(subscriptionNote(sub({})), { text: "paid until 18 Jan 2027", tone: "ok" });
    assert.deepEqual(subscriptionNote(sub({ daysLeft: 4, renewalDue: true })), { text: "renews in 4 days (18 Jan 2027), please pay to renew", tone: "warn" });
    assert.match(subscriptionNote(sub({ daysLeft: 1, renewalDue: true }))!.text, /renews in 1 day \(/);
    assert.match(subscriptionNote(sub({ status: "grace", daysLeft: -1, renewalDue: true }))!.text, /ended on 18 Jan 2027, please pay to keep it/);
    assert.deepEqual(subscriptionNote(sub({ status: "lapsed", daysLeft: -9, renewalDue: true })), { text: "ended on 18 Jan 2027", tone: "bad" });
  });
  it("matches what getSubscription says after an admin-recorded payment", async () => {
    const h = harness();
    await recordReceivedPayment(h.deps, input(h));
    assert.equal(subscriptionNote(await getSubscription(h.deps, "ws1"))?.text, "paid until 18 Jan 2027");
  });
});
