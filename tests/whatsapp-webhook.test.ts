/**
 * WhatsApp marketing: Meta webhooks. Signature verification (checked before anything changes), the subscribe
 * handshake, payload parsing against Meta's documented shape, forward-only status updates, pricing capture,
 * tenant-scoped STOP handling, and the public route end to end.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { GET, POST } from "../src/app/api/whatsapp/webhook/route";
import { FEATURES } from "../src/lib/features";
import { getWaStoreForSystem } from "../src/lib/whatsapp";
import { MemoryWaStore } from "../src/lib/whatsapp/memory-store";
import type { WaStore } from "../src/lib/whatsapp/store";
import type { WaContactInput } from "../src/lib/whatsapp/types";
import { validateContactInput } from "../src/lib/whatsapp/validate";
import { answerSubscribeChallenge, applyWebhookEvents, parseWebhookPayload, signBody, verifySignature, WebhookVerificationError } from "../src/lib/whatsapp/webhook";

const SECRET = "app-secret-for-tests";
const A = "ws-a";
const B = "ws-b";
const PNID_A = "1055550001";
const PNID_B = "1055550002";

function statusPayload(phoneNumberId: string, statuses: unknown[]) {
  return { object: "whatsapp_business_account", entry: [{ id: "2055550002", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "919876543210", phone_number_id: phoneNumberId }, statuses } }] }] };
}
function inboundPayload(phoneNumberId: string, messages: unknown[]) {
  return { object: "whatsapp_business_account", entry: [{ id: "2055550002", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: phoneNumberId }, messages } }] }] };
}
const ts = (iso: string) => String(Math.floor(Date.parse(iso) / 1000));

function contactInput(over: Partial<WaContactInput> = {}): Required<WaContactInput> {
  const r = validateContactInput({ name: "Priya", phone: "9876543210", consentStatus: "opted_in", consentSource: "signup form", ...over });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

/** Two tenants, each with a connected number and one submitted recipient. */
async function seed(store: WaStore) {
  const out: Record<string, { campaignId: string; recipientId: string; contactId: string; wamid: string }> = {};
  for (const [ws, pnid] of [[A, PNID_A], [B, PNID_B]] as const) {
    await store.saveAccount(ws, { provider: "meta", wabaId: "w", phoneNumberId: pnid, displayPhone: "", verifiedName: "", qualityRating: null, secretEnc: "sealed" });
    const tpl = (await store.syncTemplates(ws, [{ name: "t", language: "en", category: "MARKETING", status: "APPROVED", headerFormat: "NONE", headerText: "", body: "Hi {{1}}", footer: "", bodyVariables: 1 }]))[0];
    const contact = await store.createContact(ws, contactInput());
    const campaign = await store.createCampaign(ws, { title: "c", templateId: tpl.id, variables: [{ source: "contact.name", value: "" }], mediaUrl: null, audience: { type: "all" }, scheduledFor: null, createdById: null });
    await store.enqueueRecipients(ws, campaign.id, [{ contactId: contact.id, phone: contact.phone, status: "queued" }]);
    await store.updateCampaign(ws, campaign.id, { status: "sending" });
    const [r] = await store.listRecipients(ws, campaign.id);
    const wamid = `wamid.${ws}`;
    await store.updateRecipient(ws, r.id, { status: "submitted", providerMessageId: wamid, submittedAt: new Date().toISOString() });
    out[ws] = { campaignId: campaign.id, recipientId: r.id, contactId: contact.id, wamid };
  }
  return out;
}

describe("signature and handshake", () => {
  it("accepts the HMAC-SHA256 of the exact body and rejects everything else", () => {
    const body = JSON.stringify({ hello: "world" });
    verifySignature(body, signBody(body, SECRET), SECRET);
    assert.throws(() => verifySignature(body, null, SECRET), WebhookVerificationError);
    assert.throws(() => verifySignature(body, "sha256=deadbeef", SECRET), WebhookVerificationError);
    assert.throws(() => verifySignature(body + " ", signBody(body, SECRET), SECRET), WebhookVerificationError, "any change to the body breaks it");
    assert.throws(() => verifySignature(body, signBody(body, "another-secret"), SECRET), WebhookVerificationError);
    assert.throws(() => verifySignature(body, signBody(body, ""), ""), WebhookVerificationError, "no secret configured: nothing verifies");
  });

  it("answers Meta's subscribe challenge only for the right token", () => {
    const ok = new URLSearchParams({ "hub.mode": "subscribe", "hub.verify_token": "tok", "hub.challenge": "12345" });
    assert.equal(answerSubscribeChallenge(ok, "tok"), "12345");
    assert.equal(answerSubscribeChallenge(ok, "other"), null);
    assert.equal(answerSubscribeChallenge(new URLSearchParams({ "hub.mode": "unsubscribe", "hub.verify_token": "tok", "hub.challenge": "1" }), "tok"), null);
    assert.equal(answerSubscribeChallenge(ok, ""), null);
    assert.equal(answerSubscribeChallenge(new URLSearchParams(), "tok"), null);
  });
});

describe("payload parsing", () => {
  it("reads statuses with errors and pricing, and inbound text, button and interactive replies", () => {
    const events = parseWebhookPayload({
      entry: [
        {
          changes: [
            {
              field: "messages",
              value: {
                metadata: { phone_number_id: PNID_A },
                statuses: [
                  { id: "wamid.1", status: "delivered", timestamp: ts("2026-10-19T10:00:00Z"), pricing: { billable: true, pricing_model: "CBP", category: "marketing" } },
                  { id: "wamid.2", status: "failed", timestamp: ts("2026-10-19T10:01:00Z"), errors: [{ code: 131026, title: "Undeliverable", message: "Message undeliverable", error_data: { details: "Not on WhatsApp" } }] },
                  { id: "wamid.3", status: "deleted" },
                  { status: "sent" },
                ],
                messages: [
                  { id: "wamid.in1", from: "+91 98765 43210", type: "text", text: { body: "STOP" } },
                  { id: "wamid.in2", from: "919123456780", type: "button", button: { text: "Stop promotions" } },
                  { id: "wamid.in3", from: "919555500000", type: "interactive", interactive: { button_reply: { title: "Yes" } } },
                  { id: "wamid.in4", from: "919555500001", type: "image" },
                ],
              },
            },
            { field: "account_update", value: {} },
          ],
        },
      ],
    });
    assert.deepEqual(events, [
      { kind: "status", phoneNumberId: PNID_A, messageId: "wamid.1", status: "delivered", at: "2026-10-19T10:00:00.000Z", billable: true, pricingCategory: "marketing" },
      { kind: "status", phoneNumberId: PNID_A, messageId: "wamid.2", status: "failed", at: "2026-10-19T10:01:00.000Z", errorCode: "131026", error: "Not on WhatsApp" },
      { kind: "inbound", phoneNumberId: PNID_A, from: "919876543210", text: "STOP", type: "text", profileName: "", at: null, messageId: "wamid.in1" },
      { kind: "inbound", phoneNumberId: PNID_A, from: "919123456780", text: "Stop promotions", type: "button", profileName: "", at: null, messageId: "wamid.in2" },
      { kind: "inbound", phoneNumberId: PNID_A, from: "919555500000", text: "Yes", type: "button", profileName: "", at: null, messageId: "wamid.in3" },
      // Kept for the inbox (a photo without a caption); never treated as an opt-out.
      { kind: "inbound", phoneNumberId: PNID_A, from: "919555500001", text: "", type: "image", profileName: "", at: null, messageId: "wamid.in4" },
    ]);
  });

  it("ignores junk instead of throwing", () => {
    assert.deepEqual(parseWebhookPayload(null), []);
    assert.deepEqual(parseWebhookPayload({}), []);
    assert.deepEqual(parseWebhookPayload({ entry: [{ changes: [{ field: "messages", value: { statuses: [{ id: "x", status: "sent" }] } }] }] }), [], "no phone number id, no workspace");
  });
});

describe("applying events", () => {
  it("moves a message forward on provider evidence, with Meta's timestamps, and records pricing", async () => {
    const store = new MemoryWaStore();
    const s = await seed(store);
    const sum = await applyWebhookEvents(store, parseWebhookPayload(statusPayload(PNID_A, [{ id: s[A].wamid, status: "sent", timestamp: ts("2026-10-19T10:00:00Z") }, { id: s[A].wamid, status: "delivered", timestamp: ts("2026-10-19T10:00:05Z"), pricing: { billable: true, category: "marketing" } }])));
    assert.equal(sum.statusesApplied, 2);
    const [r] = await store.listRecipients(A, s[A].campaignId);
    assert.equal(r.status, "delivered");
    assert.equal(r.sentAt, "2026-10-19T10:00:00.000Z");
    assert.equal(r.deliveredAt, "2026-10-19T10:00:05.000Z");
    assert.equal(r.readAt, null);
    assert.equal(r.billable, true);
    assert.equal(r.pricingCategory, "marketing");
    assert.equal((await store.getCampaignStats(A, s[A].campaignId)).billable, 1);
  });

  it("out-of-order and duplicate callbacks are harmless", async () => {
    const store = new MemoryWaStore();
    const s = await seed(store);
    const ev = (status: string, t: string) => parseWebhookPayload(statusPayload(PNID_A, [{ id: s[A].wamid, status, timestamp: ts(t) }]));
    await applyWebhookEvents(store, ev("read", "2026-10-19T10:00:10Z"));
    const late = await applyWebhookEvents(store, [...ev("delivered", "2026-10-19T10:00:05Z"), ...ev("sent", "2026-10-19T10:00:00Z"), ...ev("read", "2026-10-19T10:00:10Z")]);
    assert.equal(late.statusesApplied, 0);
    assert.equal(late.statusesIgnored, 3);
    const [r] = await store.listRecipients(A, s[A].campaignId);
    assert.equal(r.status, "read");
    assert.equal(r.readAt, "2026-10-19T10:00:10.000Z");
    assert.equal(r.deliveredAt, null, "never invented: Meta only reported read");
  });

  it("a failed callback records Meta's reason, but cannot undo a delivery", async () => {
    const store = new MemoryWaStore();
    const s = await seed(store);
    await applyWebhookEvents(store, parseWebhookPayload(statusPayload(PNID_A, [{ id: s[A].wamid, status: "failed", timestamp: ts("2026-10-19T10:00:00Z"), errors: [{ code: 131049, message: "Not delivered to maintain healthy ecosystem engagement" }] }])));
    const [failed] = await store.listRecipients(A, s[A].campaignId);
    assert.equal(failed.status, "failed");
    assert.equal(failed.errorCode, "131049");
    assert.match(failed.error ?? "", /healthy ecosystem/);

    await applyWebhookEvents(store, parseWebhookPayload(statusPayload(PNID_B, [{ id: s[B].wamid, status: "delivered", timestamp: ts("2026-10-19T10:00:00Z") }, { id: s[B].wamid, status: "failed", timestamp: ts("2026-10-19T10:00:01Z") }])));
    assert.equal((await store.listRecipients(B, s[B].campaignId))[0].status, "delivered");
  });

  it("does not move a message we have not handed to Meta", async () => {
    const store = new MemoryWaStore();
    const s = await seed(store);
    await store.updateRecipient(A, s[A].recipientId, { status: "sending", providerMessageId: null });
    const sum = await applyWebhookEvents(store, [{ kind: "status", phoneNumberId: PNID_A, messageId: "wamid.unknown", status: "delivered", at: null }]);
    assert.equal(sum.statusesIgnored, 1);
    assert.equal((await store.listRecipients(A, s[A].campaignId))[0].status, "sending");
  });

  it("a callback can only touch the workspace that owns the receiving number", async () => {
    const store = new MemoryWaStore();
    const s = await seed(store);
    // Workspace A's number reporting on workspace B's message id: ignored.
    const sum = await applyWebhookEvents(store, parseWebhookPayload(statusPayload(PNID_A, [{ id: s[B].wamid, status: "delivered", timestamp: ts("2026-10-19T10:00:00Z") }])));
    assert.equal(sum.statusesApplied, 0);
    assert.equal((await store.listRecipients(B, s[B].campaignId))[0].status, "submitted");
  });

  it("events for an unknown phone number change nothing", async () => {
    const store = new MemoryWaStore();
    const s = await seed(store);
    const sum = await applyWebhookEvents(store, parseWebhookPayload(statusPayload("9999999", [{ id: s[A].wamid, status: "delivered", timestamp: ts("2026-10-19T10:00:00Z") }])));
    assert.equal(sum.unknownAccount, 1);
    assert.equal((await store.listRecipients(A, s[A].campaignId))[0].status, "submitted");
  });

  it("concurrent callbacks never regress a message", async () => {
    const store = new MemoryWaStore();
    const s = await seed(store);
    const one = (status: string, t: string) => parseWebhookPayload(statusPayload(PNID_A, [{ id: s[A].wamid, status, timestamp: ts(t) }]));
    await Promise.all([applyWebhookEvents(store, one("read", "2026-10-19T10:00:10Z")), applyWebhookEvents(store, one("delivered", "2026-10-19T10:00:05Z")), applyWebhookEvents(store, one("sent", "2026-10-19T10:00:00Z"))]);
    assert.equal((await store.listRecipients(A, s[A].campaignId))[0].status, "read");
  });

  it("STOP opts the sender out in the receiving workspace only", async () => {
    const store = new MemoryWaStore();
    const s = await seed(store);
    const sum = await applyWebhookEvents(store, parseWebhookPayload(inboundPayload(PNID_A, [{ id: "wamid.in", from: "919876543210", type: "text", text: { body: " Stop " } }])));
    assert.equal(sum.optOuts, 1);
    const a = await store.getContact(A, s[A].contactId);
    assert.equal(a?.consentStatus, "opted_out");
    assert.ok(a?.optedOutAt);
    assert.equal((await store.getContact(B, s[B].contactId))?.consentStatus, "opted_in", "the same person stays opted in at the other business");
    const audit = (await store.listAudit(A))[0];
    assert.equal(audit.action, "contact.opt_out");
    assert.equal(JSON.stringify(audit).includes("919876543210"), false, "the audit trail keeps only the last digits");
  });

  it("a sentence that merely contains stop is not an opt-out", async () => {
    const store = new MemoryWaStore();
    const s = await seed(store);
    const sum = await applyWebhookEvents(store, parseWebhookPayload(inboundPayload(PNID_A, [{ id: "w1", from: "919876543210", type: "text", text: { body: "please don't stop the offers!" } }, { id: "w2", from: "919876543210", type: "text", text: { body: "hello" } }])));
    assert.equal(sum.optOuts, 0);
    assert.equal((await store.getContact(A, s[A].contactId))?.consentStatus, "opted_in");
  });

  it("an opted-out person who is queued is skipped by the processor afterwards", async () => {
    const store = new MemoryWaStore();
    const s = await seed(store);
    await store.updateRecipient(A, s[A].recipientId, { status: "queued", providerMessageId: null });
    await applyWebhookEvents(store, parseWebhookPayload(inboundPayload(PNID_A, [{ id: "w", from: "919876543210", type: "text", text: { body: "UNSUBSCRIBE" } }])));
    const { processDueWork } = await import("../src/lib/whatsapp/processor");
    const sends: unknown[] = [];
    await processDueWork({
      store,
      client: { provider: "meta", validateConnection: async () => ({ displayPhone: "", verifiedName: "", qualityRating: null }), subscribeApp: async () => {}, listTemplates: async () => [], sendTemplate: async (_c, r) => (sends.push(r), { messageId: "x", raw: {} }), sendText: async (_c, r) => (sends.push(r), { messageId: "y", raw: {} }) },
      workspaceId: A,
    });
    assert.equal(sends.length, 0);
    assert.equal((await store.listRecipients(A, s[A].campaignId))[0].errorCode, "opted_out");
  });
});

describe("public route", () => {
  const savedFlag = FEATURES.whatsappMarketing;
  const saved = { provider: process.env.WHATSAPP_MARKETING_PROVIDER, secret: process.env.META_APP_SECRET, verify: process.env.META_WEBHOOK_VERIFY_TOKEN };
  beforeEach(() => {
    FEATURES.whatsappMarketing = true; // the module is off by default on main; the route is only reachable with it on
    process.env.WHATSAPP_MARKETING_PROVIDER = "meta";
    process.env.META_APP_SECRET = SECRET;
    process.env.META_WEBHOOK_VERIFY_TOKEN = "verify-me";
    delete (globalThis as { __sitareWaMemory?: unknown }).__sitareWaMemory; // each route test starts with an empty process-wide store
  });
  afterEach(() => {
    FEATURES.whatsappMarketing = savedFlag;
    for (const [k, v] of [["WHATSAPP_MARKETING_PROVIDER", saved.provider], ["META_APP_SECRET", saved.secret], ["META_WEBHOOK_VERIFY_TOKEN", saved.verify]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const post = (body: string, headers: Record<string, string> = {}) => POST(new Request("https://app.example.com/api/whatsapp/webhook", { method: "POST", body, headers }));

  it("GET answers the handshake and refuses a wrong token", async () => {
    const good = await GET(new Request("https://app.example.com/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=777"));
    assert.equal(good.status, 200);
    assert.equal(await good.text(), "777");
    const bad = await GET(new Request("https://app.example.com/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=777"));
    assert.equal(bad.status, 403);
  });

  it("POST with a bad or missing signature is refused and changes nothing", async () => {
    const store = await getWaStoreForSystem();
    const s = await seed(store);
    const body = JSON.stringify(statusPayload(PNID_A, [{ id: s[A].wamid, status: "delivered", timestamp: ts("2026-10-19T10:00:00Z") }]));
    assert.equal((await post(body)).status, 403);
    assert.equal((await post(body, { "x-hub-signature-256": "sha256=00" })).status, 403);
    assert.equal((await post(body, { "x-hub-signature-256": signBody(body, "wrong") })).status, 403);
    assert.equal((await store.listRecipients(A, s[A].campaignId))[0].status, "submitted");
  });

  it("POST with a valid signature applies the update", async () => {
    const store = await getWaStoreForSystem();
    const s = await seed(store);
    const body = JSON.stringify(statusPayload(PNID_A, [{ id: s[A].wamid, status: "delivered", timestamp: ts("2026-10-19T10:00:00Z") }]));
    const res = await post(body, { "x-hub-signature-256": signBody(body, SECRET) });
    assert.equal(res.status, 200);
    assert.equal((await store.listRecipients(A, s[A].campaignId))[0].status, "delivered");
  });

  it("is invisible (404) when the module is not configured", async () => {
    delete process.env.WHATSAPP_MARKETING_PROVIDER;
    assert.equal((await post("{}")).status, 404);
    assert.equal((await GET(new Request("https://app.example.com/api/whatsapp/webhook?hub.mode=subscribe"))).status, 404);
  });

  it("rejects a validly signed body that is not JSON", async () => {
    const body = "not json";
    assert.equal((await post(body, { "x-hub-signature-256": signBody(body, SECRET) })).status, 400);
  });
});
