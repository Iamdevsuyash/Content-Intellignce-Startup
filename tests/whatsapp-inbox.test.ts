/**
 * WhatsApp inbox: customer messages from the webhook (every type Meta sends, profile names, retries stored once,
 * each tenant's messages kept apart, nothing stored while the flag is off), the 24-hour reply window, sending a
 * reply and what happens when Meta refuses it, delivery statuses for replies, and the signed webhook route.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { POST } from "../src/app/api/whatsapp/webhook/route";
import { FEATURES } from "../src/lib/features";
import { getWaStoreForSystem } from "../src/lib/whatsapp";
import { CloudError, type CloudClient, type SendTextRequest } from "../src/lib/whatsapp/cloud/types";
import { sealToken } from "../src/lib/whatsapp/credentials";
import { InboxError, listInbox, loadThread, replyToConversation, SERVICE_WINDOW_MS, serviceWindow } from "../src/lib/whatsapp/inbox";
import { MemoryWaStore } from "../src/lib/whatsapp/memory-store";
import { buildTextPayload } from "../src/lib/whatsapp/cloud/meta";
import { validateContactInput } from "../src/lib/whatsapp/validate";
import { applyWebhookEvents, parseWebhookPayload, signBody } from "../src/lib/whatsapp/webhook";

const A = "ws-a";
const B = "ws-b";
const PNID_A = "1055550001";
const PNID_B = "1055550002";
const CUSTOMER = "919876543210";
const T0 = Date.parse("2026-12-01T10:00:00Z");
const ts = (ms: number) => String(Math.floor(ms / 1000));

const realKey = process.env.WHATSAPP_TOKEN_KEY;
beforeEach(() => {
  process.env.WHATSAPP_TOKEN_KEY = "test-whatsapp-key-for-unit-tests";
});
afterEach(() => {
  if (realKey === undefined) delete process.env.WHATSAPP_TOKEN_KEY;
  else process.env.WHATSAPP_TOKEN_KEY = realKey;
});

function payload(phoneNumberId: string, value: Record<string, unknown>) {
  return { object: "whatsapp_business_account", entry: [{ id: "2055550002", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: phoneNumberId }, ...value } }] }] };
}
const textFrom = (from: string, body: string, id: string, at = T0, name = "Priya") =>
  payload(PNID_A, { contacts: [{ wa_id: from, profile: { name } }], messages: [{ id, from, timestamp: ts(at), type: "text", text: { body } }] });

async function world() {
  const store = new MemoryWaStore();
  for (const [ws, pnid] of [[A, PNID_A], [B, PNID_B]] as const) {
    await store.saveAccount(ws, { provider: "meta", wabaId: "2055550002", phoneNumberId: pnid, displayPhone: "", verifiedName: "", qualityRating: null, secretEnc: sealToken(ws, "token-that-is-long-enough-1234") });
  }
  return store;
}

const receive = (store: MemoryWaStore, body: unknown, at = T0) => applyWebhookEvents(store, parseWebhookPayload(body), () => new Date(at), { inbox: true });

function textClient(answer: (req: SendTextRequest) => string | Error = () => "wamid.reply1") {
  const sends: SendTextRequest[] = [];
  const client: CloudClient = {
    provider: "meta",
    validateConnection: async () => ({ displayPhone: "", verifiedName: "", qualityRating: null }),
    subscribeApp: async () => {},
    listTemplates: async () => [],
    sendTemplate: async () => {
      throw new Error("the inbox never sends templates");
    },
    sendText: async (_c, req) => {
      sends.push(req);
      const out = answer(req);
      if (out instanceof Error) throw out;
      return { messageId: out, raw: {} };
    },
  };
  return { client, sends };
}

describe("parsing customer messages", () => {
  it("reads text with the sender's profile name and Meta's timestamp", () => {
    const [e] = parseWebhookPayload(textFrom(CUSTOMER, "Is the shop open today?", "wamid.in1"));
    assert.deepEqual(e, { kind: "inbound", phoneNumberId: PNID_A, from: CUSTOMER, text: "Is the shop open today?", type: "text", profileName: "Priya", at: new Date(Math.floor(T0 / 1000) * 1000).toISOString(), messageId: "wamid.in1" });
  });

  it("reads media captions, locations, shared contacts and list replies, and skips reactions", () => {
    const events = parseWebhookPayload(
      payload(PNID_A, {
        messages: [
          { id: "1", from: CUSTOMER, type: "image", image: { id: "m1", caption: "This one in red?" } },
          { id: "2", from: CUSTOMER, type: "audio", audio: { id: "m2" } },
          { id: "3", from: CUSTOMER, type: "location", location: { latitude: 18.5, longitude: 73.8, name: "Koregaon Park" } },
          { id: "4", from: CUSTOMER, type: "contacts", contacts: [{ name: { formatted_name: "Rahul" } }] },
          { id: "5", from: CUSTOMER, type: "interactive", interactive: { list_reply: { title: "Book a visit" } } },
          { id: "6", from: CUSTOMER, type: "reaction", reaction: { message_id: "x", emoji: "👍" } },
          { id: "7", from: CUSTOMER, type: "some_new_type" },
        ],
      }),
    );
    assert.deepEqual(
      events.map((e) => (e.kind === "inbound" ? [e.type, e.text] : null)),
      [["image", "This one in red?"], ["audio", ""], ["location", "Koregaon Park"], ["contacts", "Rahul"], ["button", "Book a visit"], ["unsupported", ""]],
    );
  });
});

describe("storing customer messages", () => {
  it("creates the conversation, counts unread messages and keeps the latest preview", async () => {
    const store = await world();
    await receive(store, textFrom(CUSTOMER, "Hi", "wamid.in1", T0));
    const summary = await receive(store, textFrom(CUSTOMER, "Do you deliver?", "wamid.in2", T0 + 60_000));
    assert.equal(summary.messagesStored, 1);
    const [c] = await store.listConversations(A);
    assert.equal(c.phone, CUSTOMER);
    assert.equal(c.profileName, "Priya");
    assert.equal(c.unreadCount, 2);
    assert.equal(c.lastMessagePreview, "Do you deliver?");
    assert.equal(c.lastInboundAt, new Date(Math.floor((T0 + 60_000) / 1000) * 1000).toISOString());
    assert.deepEqual((await store.listMessages(A, c.id)).map((m) => m.body), ["Hi", "Do you deliver?"]);
  });

  it("stores a message Meta sends twice only once", async () => {
    const store = await world();
    await receive(store, textFrom(CUSTOMER, "Hi", "wamid.dup"));
    const again = await receive(store, textFrom(CUSTOMER, "Hi", "wamid.dup"));
    assert.equal(again.messagesStored, 0);
    const [c] = await store.listConversations(A);
    assert.equal(c.unreadCount, 1);
    assert.equal((await store.listMessages(A, c.id)).length, 1);
  });

  it("files each message under the business whose number received it", async () => {
    const store = await world();
    await receive(store, textFrom(CUSTOMER, "for A", "wamid.a"));
    await receive(store, { ...payload(PNID_B, { messages: [{ id: "wamid.b", from: CUSTOMER, type: "text", text: { body: "for B" } }] }) });
    const [a] = await store.listConversations(A);
    const [b] = await store.listConversations(B);
    assert.equal(a.lastMessagePreview, "for A");
    assert.equal(b.lastMessagePreview, "for B");
    assert.equal(await store.getConversation(B, a.id), null, "one tenant cannot open another's conversation");
    assert.deepEqual(await store.listMessages(B, a.id), []);
  });

  it("stores nothing while the inbox is off, but a STOP still opts the customer out", async () => {
    const store = await world();
    const r = validateContactInput({ name: "Priya", phone: CUSTOMER, consentStatus: "opted_in", consentSource: "in-store" });
    if (!r.ok) throw new Error(r.error);
    await store.createContact(A, r.value);
    const summary = await applyWebhookEvents(store, parseWebhookPayload(textFrom(CUSTOMER, "STOP", "wamid.stop")));
    assert.equal(summary.messagesStored, 0);
    assert.equal(summary.optOuts, 1);
    assert.deepEqual(await store.listConversations(A), []);
  });

  it("with the inbox on, a STOP is both stored and honoured; a photo captioned STOP is only stored", async () => {
    const store = await world();
    const r = validateContactInput({ name: "Priya", phone: CUSTOMER, consentStatus: "opted_in", consentSource: "in-store" });
    if (!r.ok) throw new Error(r.error);
    await store.createContact(A, r.value);
    const photo = await receive(store, payload(PNID_A, { messages: [{ id: "p", from: CUSTOMER, type: "image", image: { caption: "STOP" } }] }));
    assert.equal(photo.optOuts, 0);
    const stop = await receive(store, textFrom(CUSTOMER, "STOP", "wamid.stop"));
    assert.equal(stop.optOuts, 1);
    assert.equal(stop.messagesStored, 1);
  });
});

describe("the 24-hour reply window", () => {
  it("is open for 24 hours after the customer's last message and closed when they never wrote", () => {
    const last = new Date(T0).toISOString();
    assert.equal(serviceWindow({ lastInboundAt: last }, new Date(T0 + SERVICE_WINDOW_MS - 1)).open, true);
    assert.equal(serviceWindow({ lastInboundAt: last }, new Date(T0 + SERVICE_WINDOW_MS)).open, false);
    assert.equal(serviceWindow({ lastInboundAt: last }, new Date(T0)).closesAt, new Date(T0 + SERVICE_WINDOW_MS).toISOString());
    assert.deepEqual(serviceWindow({ lastInboundAt: null }, new Date(T0)), { open: false, closesAt: null });
  });
});

describe("replying", () => {
  async function withConversation() {
    const store = await world();
    await receive(store, textFrom(CUSTOMER, "Price of the blue kurta?", "wamid.in1", T0));
    const [c] = await store.listConversations(A);
    return { store, c };
  }

  it("sends the text to the customer's number and stores it as submitted", async () => {
    const { store, c } = await withConversation();
    const { client, sends } = textClient();
    const m = await replyToConversation({ store, client, workspaceId: A, actorId: "user-1", now: () => new Date(T0 + 3600_000) }, c.id, "  It is ₹1,299.  ");
    assert.deepEqual(sends, [{ to: CUSTOMER, body: "It is ₹1,299." }]);
    assert.equal(m.status, "submitted");
    assert.equal(m.providerMessageId, "wamid.reply1");
    assert.equal(m.sentById, "user-1");
    const after = await store.getConversation(A, c.id);
    assert.equal(after?.lastDirection, "out");
    assert.equal(after?.lastMessagePreview, "It is ₹1,299.");
  });

  it("refuses after 24 hours without calling WhatsApp", async () => {
    const { store, c } = await withConversation();
    const { client, sends } = textClient();
    await assert.rejects(replyToConversation({ store, client, workspaceId: A, actorId: null, now: () => new Date(T0 + SERVICE_WINDOW_MS + 1000) }, c.id, "Hello"), (e: unknown) => e instanceof InboxError && e.status === 409 && /24 hours/.test(e.message));
    assert.equal(sends.length, 0);
  });

  it("refuses an empty or too-long message, another tenant's conversation, and a missing account", async () => {
    const { store, c } = await withConversation();
    const { client, sends } = textClient();
    const deps = { store, client, workspaceId: A, actorId: null, now: () => new Date(T0) };
    await assert.rejects(replyToConversation(deps, c.id, "   "), InboxError);
    await assert.rejects(replyToConversation(deps, c.id, "x".repeat(4097)), InboxError);
    await assert.rejects(replyToConversation({ ...deps, workspaceId: B }, c.id, "Hi"), (e: unknown) => e instanceof InboxError && e.status === 404);
    await store.deleteAccount(A);
    await assert.rejects(replyToConversation(deps, c.id, "Hi"), (e: unknown) => e instanceof InboxError && e.status === 409);
    assert.equal(sends.length, 0);
  });

  it("stores Meta's refusal as a failed message, and an expired token marks the account invalid", async () => {
    const { store, c } = await withConversation();
    const refused = textClient(() => new CloudError({ httpStatus: 400, code: 131026, message: "Message undeliverable", hadErrorBody: true }));
    const m = await replyToConversation({ store, client: refused.client, workspaceId: A, actorId: null, now: () => new Date(T0) }, c.id, "Hi");
    assert.equal(m.status, "failed");
    assert.equal(m.error, "Message undeliverable");
    assert.equal((await store.getAccount(A))?.status, "connected");

    const expired = textClient(() => new CloudError({ httpStatus: 401, code: 190, message: "Token expired", hadErrorBody: true }));
    await replyToConversation({ store, client: expired.client, workspaceId: A, actorId: null, now: () => new Date(T0) }, c.id, "Hi");
    assert.equal((await store.getAccount(A))?.status, "invalid");
  });

  it("says a timed-out reply may still have arrived", async () => {
    const { store, c } = await withConversation();
    const { client } = textClient(() => new CloudError({ message: "timeout", hadErrorBody: false, network: true }));
    const m = await replyToConversation({ store, client, workspaceId: A, actorId: null, now: () => new Date(T0) }, c.id, "Hi");
    assert.equal(m.status, "failed");
    assert.match(m.error ?? "", /may or may not have arrived/);
  });

  it("builds Meta's text payload with link previews off", () => {
    assert.deepEqual(buildTextPayload({ to: CUSTOMER, body: "Hi" }), { messaging_product: "whatsapp", recipient_type: "individual", to: CUSTOMER, type: "text", text: { preview_url: false, body: "Hi" } });
  });
});

describe("delivery of replies", () => {
  it("moves a reply forward only, and ignores a late failure after delivery", async () => {
    const store = await world();
    await receive(store, textFrom(CUSTOMER, "Hi", "wamid.in1"));
    const [c] = await store.listConversations(A);
    await replyToConversation({ store, client: textClient(() => "wamid.out1").client, workspaceId: A, actorId: null, now: () => new Date(T0) }, c.id, "Hello!");
    const status = (s: string) => payload(PNID_A, { statuses: [{ id: "wamid.out1", status: s, timestamp: ts(T0) }] });
    const statusOf = async () => (await store.findMessageByProviderId(A, "wamid.out1"))?.status;

    assert.equal((await receive(store, status("delivered"))).statusesApplied, 1);
    assert.equal(await statusOf(), "delivered");
    assert.equal((await receive(store, status("sent"))).statusesIgnored, 1, "an older status arriving late changes nothing");
    await receive(store, status("failed"));
    assert.equal(await statusOf(), "delivered");
    await receive(store, status("read"));
    assert.equal(await statusOf(), "read");
  });

  it("does not look for replies while the inbox is off", async () => {
    const store = await world();
    const summary = await applyWebhookEvents(store, parseWebhookPayload(payload(PNID_A, { statuses: [{ id: "wamid.unknown", status: "read", timestamp: ts(T0) }] })));
    assert.equal(summary.statusesIgnored, 1);
  });
});

describe("reading the inbox", () => {
  it("lists conversations newest first with the saved contact's name and the reply window", async () => {
    const store = await world();
    const r = validateContactInput({ name: "Priya Sharma", phone: CUSTOMER, consentStatus: "unknown" });
    if (!r.ok) throw new Error(r.error);
    await store.createContact(A, r.value);
    await receive(store, textFrom(CUSTOMER, "first", "wamid.1", T0));
    await receive(store, textFrom("919123456780", "second", "wamid.2", T0 + 1000, "Anil"));
    const list = await listInbox(store, A, new Date(T0 + 2000));
    assert.deepEqual(list.map((c) => [c.phone, c.contactName, c.profileName, c.window.open]), [["919123456780", null, "Anil", true], [CUSTOMER, "Priya Sharma", "Priya", true]]);
    const thread = await loadThread(store, A, list[1].id, new Date(T0));
    assert.equal(thread.contact?.name, "Priya Sharma");
    await assert.rejects(loadThread(store, B, list[1].id), (e: unknown) => e instanceof InboxError && e.status === 404);
  });
});

describe("webhook route with the inbox on", () => {
  const saved = { marketing: FEATURES.whatsappMarketing, inbox: FEATURES.whatsappInbox, provider: process.env.WHATSAPP_MARKETING_PROVIDER, secret: process.env.META_APP_SECRET };
  beforeEach(() => {
    FEATURES.whatsappMarketing = true;
    FEATURES.whatsappInbox = true;
    process.env.WHATSAPP_MARKETING_PROVIDER = "meta";
    process.env.META_APP_SECRET = "app-secret-for-tests";
    delete (globalThis as { __sitareWaMemory?: unknown }).__sitareWaMemory;
  });
  afterEach(() => {
    FEATURES.whatsappMarketing = saved.marketing;
    FEATURES.whatsappInbox = saved.inbox;
    for (const [k, v] of [["WHATSAPP_MARKETING_PROVIDER", saved.provider], ["META_APP_SECRET", saved.secret]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("stores a signed customer message and refuses an unsigned one", async () => {
    const store = await getWaStoreForSystem();
    await store.saveAccount(A, { provider: "meta", wabaId: "w", phoneNumberId: PNID_A, displayPhone: "", verifiedName: "", qualityRating: null, secretEnc: "sealed" });
    const body = JSON.stringify(textFrom(CUSTOMER, "Hello from WhatsApp", "wamid.route"));
    const post = (headers: Record<string, string>) => POST(new Request("https://app.example.com/api/whatsapp/webhook", { method: "POST", body, headers }));
    assert.equal((await post({})).status, 403);
    assert.deepEqual(await store.listConversations(A), []);
    assert.equal((await post({ "x-hub-signature-256": signBody(body, "app-secret-for-tests") })).status, 200);
    const [c] = await store.listConversations(A);
    assert.equal(c.lastMessagePreview, "Hello from WhatsApp");
  });
});
