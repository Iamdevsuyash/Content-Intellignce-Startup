/** Plans/feature gating, the margin engine, appointments stats and their repositories. No network. */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { appointmentStats, followUpsDue, reminderText, whatsappLink } from "../src/lib/appointments/service";
import { FEATURES as MODULES } from "../src/lib/features";
import { hasFeature, moduleEnabled, offeredTo, planFeatures, requiredPlan, segmentOf } from "../src/lib/plans";
import { analyzeProduct, creditAdjustedCost, effectiveCost, orderMessage, summarize } from "../src/lib/stock/margins";
import type { Appointment, Customer, Product, SupplierQuote } from "../src/lib/types";

before(() => {
  delete process.env.DATABASE_URL;
});

const product = (over: Partial<Product> = {}): Product => ({
  id: "p1",
  workspaceId: "w",
  name: "Toothpaste",
  category: "Oral care",
  unit: "tube",
  mrp: 100,
  sellingPrice: 100,
  stock: 20,
  reorderLevel: 10,
  monthlySales: 30,
  expiryDate: null,
  createdAt: "",
  updatedAt: "",
  ...over,
});
const quote = (over: Partial<SupplierQuote>): SupplierQuote => ({
  id: "q",
  workspaceId: "w",
  productId: "p1",
  supplier: "A",
  phone: "",
  costPrice: 80,
  schemeBuy: 0,
  schemeFree: 0,
  discountPct: 0,
  creditDays: 0,
  minOrderQty: 0,
  notes: "",
  updatedAt: "",
  ...over,
});

describe("plans", () => {
  it("segments clinics and businesses", () => {
    assert.equal(segmentOf("healthcare-dental"), "clinic");
    assert.equal(segmentOf("restaurant"), "business");
  });

  it("gates features by plan and segment", () => {
    const clinicStarter = { industry: "healthcare-clinic" as const, plan: "starter" };
    const clinicGrowth = { industry: "healthcare-clinic" as const, plan: "growth" };
    const shopGrowth = { industry: "ecommerce" as const, plan: "growth" };
    assert.equal(hasFeature(clinicStarter, "content"), true);
    assert.equal(hasFeature(clinicStarter, "coworker"), false);
    assert.equal(hasFeature(clinicGrowth, "appointments"), true);
    assert.equal(hasFeature(clinicGrowth, "stock"), false, "pharmacy stock is Pro for clinics");
    assert.equal(hasFeature(shopGrowth, "stock"), true, "margins are Growth for businesses");
    assert.equal(hasFeature(shopGrowth, "appointments"), false);
    assert.equal(offeredTo("ecommerce", "prescriptions"), false);
    assert.equal(requiredPlan("ecommerce", "appointments"), "pro");
    assert.equal(hasFeature({ industry: "fitness", plan: "bogus" }, "coworker"), false, "unknown plan = starter");
    assert.ok(planFeatures("clinic", "pro").length > planFeatures("clinic", "starter").length);
  });

  it("ties each plan feature to its module flag", () => {
    for (const [plan, mod] of [["coworker", "coworker"], ["customers", "customers"], ["prescriptions", "customers"], ["appointments", "appointments"], ["stock", "stock"]] as const) {
      assert.equal(moduleEnabled(plan), MODULES[mod], plan);
    }
    assert.equal(moduleEnabled("content"), true, "the MVP has no module flag");
  });
});

describe("margin engine", () => {
  it("applies schemes, discounts and credit", () => {
    assert.equal(effectiveCost(quote({ costPrice: 110, schemeBuy: 10, schemeFree: 1 })), 100);
    assert.equal(effectiveCost(quote({ costPrice: 100, discountPct: 5 })), 95);
    assert.ok(creditAdjustedCost(quote({ costPrice: 100, creditDays: 30 })) < 100);
  });

  it("picks the cheapest real cost, not the cheapest invoice", () => {
    const quotes = [quote({ id: "cheap-invoice", supplier: "Cash only", costPrice: 80 }), quote({ id: "scheme", supplier: "Scheme + credit", costPrice: 84, schemeBuy: 10, schemeFree: 1, creditDays: 30 })];
    const a = analyzeProduct(product(), quotes);
    assert.equal(a.best?.quote.id, "scheme");
    assert.equal(a.verdict, "star");
    assert.ok(a.switchSaving > 0);
    assert.equal(a.monthlyProfit, Math.round(a.best!.marginRs * 30));
  });

  it("ignores a minimum order that ties up more than 6 months of sales", () => {
    const a = analyzeProduct(product({ monthlySales: 2 }), [quote({ id: "bulk", costPrice: 50, minOrderQty: 100 }), quote({ id: "small", costPrice: 70 })]);
    assert.equal(a.best?.quote.id, "small");
  });

  it("flags low margin, slow movers, reorder and expiry", () => {
    const today = new Date("2026-10-06T10:00:00");
    assert.equal(analyzeProduct(product(), [quote({ costPrice: 95 })], today).verdict, "renegotiate");
    const slow = analyzeProduct(product({ monthlySales: 2, stock: 30 }), [quote({})], today);
    assert.equal(slow.verdict, "review");
    const low = analyzeProduct(product({ stock: 4, expiryDate: "2026-10-30" }), [quote({ minOrderQty: 50 })], today);
    assert.equal(low.reorder.needed, true);
    assert.equal(low.reorder.suggestedQty, 50, "respects the minimum order");
    assert.equal(low.expiry.warning, true);
    assert.equal(analyzeProduct(product(), [], today).verdict, "no-quotes");
    const s = summarize([low, slow]);
    assert.equal(s.reorderCount, 1);
    assert.equal(s.expiringCount, 1);
  });

  it("writes a WhatsApp order", () => {
    assert.match(orderMessage("SmileCare", [{ product: product(), qty: 12 }]), /Toothpaste — 12 tubes/);
  });
});

describe("appointments", () => {
  const now = new Date("2026-10-06T09:00:00");
  const appt = (over: Partial<Appointment>): Appointment => ({
    id: "a",
    workspaceId: "w",
    customerId: "c1",
    startsAt: "2026-10-06T11:00:00.000Z",
    durationMin: 15,
    service: "Check-up",
    status: "booked",
    remindedAt: null,
    followUpOn: null,
    notes: "",
    createdAt: "",
    updatedAt: "",
    ...over,
  });
  const customers = [{ id: "c1", name: "Priya Sharma", phone: "9876543210" } as Customer];

  it("computes no-show rate and reminders due", () => {
    const list = [
      appt({ id: "1", startsAt: new Date(now.getTime() - 5 * 86_400_000).toISOString(), status: "completed" }),
      appt({ id: "2", startsAt: new Date(now.getTime() - 3 * 86_400_000).toISOString(), status: "no-show" }),
      appt({ id: "3", startsAt: new Date(now.getTime() + 3_600_000).toISOString() }),
      appt({ id: "4", startsAt: new Date(now.getTime() + 2 * 3_600_000).toISOString(), remindedAt: now.toISOString() }),
    ];
    const s = appointmentStats(list, now);
    assert.equal(s.noShowRate30d, 50);
    assert.equal(s.needReminder, 1);
    assert.equal(s.upcoming7d, 2);
  });

  it("lists follow-ups unless a later visit is booked", () => {
    const done = appt({ id: "1", startsAt: "2026-09-20T10:00:00.000Z", status: "completed", followUpOn: "2026-10-04" });
    assert.equal(followUpsDue([done], customers, now)[0].overdue, true);
    const rebooked = appt({ id: "2", startsAt: "2026-10-08T10:00:00.000Z" });
    assert.equal(followUpsDue([done, rebooked], customers, now).length, 0);
  });

  it("writes reminders and WhatsApp links", () => {
    assert.match(reminderText("SmileCare", customers[0], appt({})), /Namaste Priya.*SmileCare/);
    assert.ok(whatsappLink("98765 43210", "hi").startsWith("https://wa.me/919876543210"));
  });

  it("static repository: demo data, workspace scoping and customer checks", async () => {
    const { StaticRepository } = await import("../src/lib/data/static-repository");
    const repo = new StaticRepository();
    assert.ok((await repo.listProducts("ws_smilecare")).length >= 5);
    assert.ok((await repo.listAppointments("ws_smilecare")).length >= 5);
    assert.deepEqual(await repo.listProducts("ws_other"), []);
    await assert.rejects(repo.createAppointment("ws_other", { customerId: "cust_demo_priya", startsAt: now.toISOString(), durationMin: 15, service: "", status: "booked", followUpOn: null, notes: "" }));
    await assert.rejects(repo.upsertSupplierQuote("ws_other", "prod_demo_paste", { supplier: "X", phone: "", costPrice: 1, schemeBuy: 0, schemeFree: 0, discountPct: 0, creditDays: 0, minOrderQty: 0, notes: "" }));
    const ws = await repo.updateWorkspace("ws_smilecare", { plan: "starter" });
    assert.equal((await repo.getWorkspace("ws_smilecare"))?.plan, "starter", "demo plan switch persists");
    assert.equal(ws.plan, "starter");
  });
});
