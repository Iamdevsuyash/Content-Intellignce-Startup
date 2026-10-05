/**
 * Business co-worker (brief, chat, web search abstraction) and the per-business customer
 * assistant (portal privacy, consent, emergencies, prescriptions). Mock providers, no network.
 */
import assert from "node:assert/strict";
import { afterEach, before, describe, it } from "node:test";

const realFetch = globalThis.fetch;
const realWarn = console.warn;
before(() => {
  process.env.AI_PROVIDER = "mock";
  delete process.env.DATABASE_URL;
  delete process.env.TAVILY_API_KEY;
  delete process.env.BRAVE_SEARCH_API_KEY;
  delete process.env.WEB_SEARCH_PROVIDER;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  delete process.env.TAVILY_API_KEY;
  delete process.env.WEB_SEARCH_PROVIDER;
});

const WS = "ws_smilecare";

describe("business co-worker", () => {
  it("builds a complete brief from the playbook when no model or web search is configured", async () => {
    const { buildCoworkerBrief } = await import("../src/lib/coworker/service");
    const { coworkerBriefContentSchema } = await import("../src/lib/coworker/schemas");
    const brief = await buildCoworkerBrief(WS);
    assert.equal(brief.status, "ready", brief.error ?? "");
    assert.equal(brief.provider, "playbook");
    const content = coworkerBriefContentSchema.parse(brief.content);
    assert.ok(content.trends.length >= 2);
    assert.ok(content.products.some((p) => /toothpaste|floss|interdental|aligner/i.test(p.name)), "dental products");
    assert.ok(content.moves.some((m) => /Google Business Profile/.test(m.area)));
    assert.ok(content.moves.some((m) => /Data protection/.test(m.area)), "DPDP consent move");
    assert.ok(content.weeklyPlan.length >= 3);
    const { getRepository } = await import("../src/lib/data");
    assert.equal((await (await getRepository()).getLatestBrief(WS))?.id, brief.id);
  });

  it("answers product questions from the playbook in mock mode", async () => {
    const { coworkerChat } = await import("../src/lib/coworker/service");
    const { loadWorkspaceContext } = await import("../src/lib/ai/context");
    const ctx = await loadWorkspaceContext(WS);
    const r = await coworkerChat(ctx, { messages: [{ role: "user", content: "Which pre-packed products should I stock?" }] });
    assert.match(r.data, /Sensitivity toothpaste/);
    assert.deepEqual(r.sources, []);
  });

  it("web search: normalises Tavily results, de-duplicates, and never throws", async () => {
    process.env.TAVILY_API_KEY = "t";
    const { webSearchMany, webSearch, resolveWebSearchProvider } = await import("../src/lib/web/search");
    assert.equal(resolveWebSearchProvider().provider, "tavily");
    globalThis.fetch = (async () =>
      Response.json({
        results: [
          { title: "<b>Dental</b> trends", url: "https://a.test/1", content: "Aligners   rising" },
          { title: "No url", url: "javascript:alert(1)", content: "x" },
        ],
      })) as typeof fetch;
    const merged = await webSearchMany(["q1", "q2"]);
    assert.deepEqual(merged, [{ title: "Dental trends", url: "https://a.test/1", snippet: "Aligners rising" }]);

    console.warn = () => undefined;
    globalThis.fetch = (async () => new Response("nope", { status: 500 })) as typeof fetch;
    assert.deepEqual(await webSearch("q"), []);
  });
});

describe("customer assistant", () => {
  it("portal view never exposes private notes or the token record", async () => {
    const { loadPortal, publicPortal } = await import("../src/lib/customers/portal");
    const { DEMO_PATIENT_TOKEN } = await import("../src/lib/data/demo-customers");
    const view = await loadPortal(DEMO_PATIENT_TOKEN);
    assert.ok(view);
    const pub = JSON.stringify(publicPortal(view));
    assert.ok(!pub.includes("gingivitis). Sensitive"), "private note leaked");
    assert.ok(!pub.includes(DEMO_PATIENT_TOKEN), "token leaked");
    assert.equal(view.business.healthcare, true);
    assert.ok(view.messages.some((m) => m.kind === "prescription"));
    assert.equal(await loadPortal("bad token!"), null);
    assert.equal(await loadPortal("x".repeat(30)), null);
  });

  it("answers prescription questions by restating the prescription exactly", async () => {
    const { answerCustomer } = await import("../src/lib/customers/service");
    const { getRepository } = await import("../src/lib/data");
    const repo = await getRepository();
    const priya = (await repo.getCustomer(WS, "cust_demo_priya"))!;
    const turn = await answerCustomer(priya, "How often do I use the mouthwash?");
    assert.equal(turn.escalated, false);
    assert.match(turn.reply, /Chlorhexidine 0\.12% mouthwash/);
    assert.match(turn.reply, /Twice daily after brushing/);
    assert.match(turn.reply, /don't change the dose/);
    const thread = await repo.listCustomerMessages(WS, priya.id);
    assert.deepEqual(thread.slice(-2).map((m) => m.sender), ["customer", "assistant"]);
  });

  it("escalates emergencies without calling a model", async () => {
    const { answerCustomer, isEmergency, EMERGENCY_REPLY } = await import("../src/lib/customers/service");
    const { getRepository } = await import("../src/lib/data");
    const priya = (await (await getRepository()).getCustomer(WS, "cust_demo_priya"))!;
    assert.ok(isEmergency("my gums have heavy bleeding that won't stop"));
    assert.ok(!isEmergency("my gums bleed a little when brushing"));
    globalThis.fetch = (() => {
      throw new Error("no model call expected");
    }) as typeof fetch;
    const turn = await answerCustomer(priya, "I have chest pain and can't breathe");
    assert.equal(turn.escalated, true);
    assert.equal(turn.reply, EMERGENCY_REPLY);
    assert.match(turn.reply, /112/);
  });

  it("drafts general morning tips without medicines", async () => {
    const { draftCustomerTip } = await import("../src/lib/customers/service");
    const { getDemoDataset } = await import("../src/lib/demo/seed");
    const { workspace } = getDemoDataset();
    const r = await draftCustomerTip(workspace, "What to eat in the morning", null, "tip");
    assert.match(r.data.body, /breakfast/i);
    assert.doesNotMatch(r.data.body, /\bmg\b|tablet/i);
  });

  it("validates consent and prescriptions at the API boundary", async () => {
    const { customerCreateSchema, sendMessageSchema } = await import("../src/lib/customers/schemas");
    assert.equal(customerCreateSchema.safeParse({ name: "Ravi Kumar" }).success, false, "consent required");
    assert.equal(customerCreateSchema.safeParse({ name: "Ravi Kumar", consent: true }).success, true);
    const noReg = sendMessageSchema.safeParse({ kind: "prescription", prescription: { doctorName: "Dr. A Rao", registrationNumber: "", items: [{ medicine: "Paracetamol 500" }] } });
    assert.equal(noReg.success, false, "registration number required");
    const ok = sendMessageSchema.safeParse({ kind: "prescription", prescription: { doctorName: "Dr. A Rao", registrationNumber: "KMC-1234", items: [{ medicine: "Paracetamol 500" }] } });
    assert.equal(ok.success, true);
  });

  it("builds WhatsApp share links with an Indian country code", async () => {
    const { shareLinks } = await import("../src/lib/customers/service");
    const { getRepository } = await import("../src/lib/data");
    const priya = (await (await getRepository()).getCustomer(WS, "cust_demo_priya"))!;
    const links = shareLinks({ ...priya, phone: "98765 43210" }, "https://x.test/c/abc", "Your tip", "SmileCare");
    assert.ok(links.whatsapp.startsWith("https://wa.me/919876543210?text="));
    assert.equal(links.email, null);
  });

  it("customer data is workspace-scoped", async () => {
    const { getRepository } = await import("../src/lib/data");
    const repo = await getRepository();
    assert.equal(await repo.getCustomer("ws_other", "cust_demo_priya"), null);
    assert.deepEqual(await repo.listCustomerMessages("ws_other", "cust_demo_priya"), []);
    await assert.rejects(repo.addCustomerMessage("ws_other", "cust_demo_priya", { kind: "tip", sender: "business", title: "x", body: "hello there", data: {} }));
  });
});
