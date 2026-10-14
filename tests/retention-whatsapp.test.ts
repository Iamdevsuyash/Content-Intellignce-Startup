/**
 * Retention phase 1 foundation (WhatsApp Business API): the provider contract, the mock provider,
 * the Twilio adapter against stubbed fetch (it has never been run against a live account), signature
 * verification, opt-out keywords, delivery status handling, and the send rules (consent, opt-out,
 * cooldown, compliance, every attempt recorded).
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { MemoryRetentionStore } from "../src/lib/retention/memory-store";
import { isOptOutKeyword } from "../src/lib/retention/providers/keywords";
import { MOCK_SIGNATURE_HEADER, mockWhatsAppProvider, signMockWebhook } from "../src/lib/retention/providers/mock";
import { describeWhatsAppConfig, resolveWhatsAppConfig, whatsAppTemplateFor } from "../src/lib/retention/providers";
import { buildSendForm, signedPayload, twilioSignature, twilioWhatsAppProvider } from "../src/lib/retention/providers/twilio";
import { WebhookVerificationError, WhatsAppProviderError, type ResolvedWhatsAppConfig, type WhatsAppProvider } from "../src/lib/retention/providers/types";
import { buildDueList, COOLDOWN_HOURS } from "../src/lib/retention/queue";
import { sendViaApi, templateVariables, type SendViaApiDeps } from "../src/lib/retention/send";
import { advanceStatus, countsTowardCooldown } from "../src/lib/retention/status";
import type { OutreachKind, RetentionContact } from "../src/lib/retention/types";
import { validateContactInput } from "../src/lib/retention/validate";
import { applyWebhookEvents } from "../src/lib/retention/webhook";

const TWILIO_CFG: ResolvedWhatsAppConfig = {
  provider: "twilio",
  accountSid: "ACtest",
  authToken: "secret-token",
  from: "14155238886",
  webhookUrl: "https://app.example.com/api/retention/webhook",
};
const MOCK_CFG: ResolvedWhatsAppConfig = { provider: "mock", accountSid: "", authToken: "mock-secret", from: "" };

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function stubFetch(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return respond(String(url), init ?? {});
  }) as typeof fetch;
  return calls;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("opt-out keywords", () => {
  it("recognises the standard stop words, however they are typed", () => {
    for (const text of ["STOP", "stop", " Stop. ", "Unsubscribe", "CANCEL", "stop all", "Opt-out", "बंद", "स्टॉप", "band karo", "Don't message"]) {
      assert.equal(isOptOutKeyword(text), true, text);
    }
  });

  it("does not treat ordinary sentences as opt-outs", () => {
    for (const text of ["", "ok thanks", "please don't stop by tomorrow", "Can I cancel my appointment and rebook?", "start", "yes"]) {
      assert.equal(isOptOutKeyword(text), false, text);
    }
  });
});

describe("delivery status", () => {
  it("only moves forward", () => {
    assert.equal(advanceStatus("pending", "sent"), "sent");
    assert.equal(advanceStatus("sent", "delivered"), "delivered");
    assert.equal(advanceStatus("delivered", "read"), "read");
    assert.equal(advanceStatus("delivered", "sent"), null, "late 'sent' after 'delivered'");
    assert.equal(advanceStatus("read", "delivered"), null);
    assert.equal(advanceStatus("sent", "sent"), null, "retried callback");
  });

  it("failed ends an undelivered message but never undoes a delivered one", () => {
    assert.equal(advanceStatus("queued", "failed"), "failed");
    assert.equal(advanceStatus("sent", "failed"), "failed");
    assert.equal(advanceStatus("delivered", "failed"), null);
    assert.equal(advanceStatus("failed", "delivered"), null);
  });

  it("leaves wa.me and blocked rows alone", () => {
    assert.equal(advanceStatus("opened", "delivered"), null);
    assert.equal(advanceStatus("blocked", "sent"), null);
  });

  it("failed and blocked attempts do not count toward the cooldown", () => {
    assert.deepEqual((["opened", "pending", "queued", "sent", "delivered", "read", "failed", "blocked"] as const).filter(countsTowardCooldown), ["opened", "pending", "queued", "sent", "delivered", "read"]);
  });
});

describe("configuration", () => {
  it("is off unless a provider is named", () => {
    assert.equal(resolveWhatsAppConfig({}), null);
    assert.equal(resolveWhatsAppConfig({ TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", WHATSAPP_FROM: "+14155238886" }), null, "credentials alone do not opt in");
    assert.equal(resolveWhatsAppConfig({ WHATSAPP_PROVIDER: "none" }), null);
    assert.equal(resolveWhatsAppConfig({ WHATSAPP_PROVIDER: "gupshup" }), null);
    assert.deepEqual(describeWhatsAppConfig({}), { enabled: false, provider: null });
  });

  it("needs every Twilio setting", () => {
    const env = { WHATSAPP_PROVIDER: "twilio", TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", WHATSAPP_FROM: "whatsapp:+1 415 523 8886", WHATSAPP_WEBHOOK_URL: "https://x.test/api/retention/webhook" };
    assert.deepEqual(resolveWhatsAppConfig(env), { provider: "twilio", accountSid: "AC1", authToken: "t", from: "14155238886", baseUrl: undefined, webhookUrl: "https://x.test/api/retention/webhook" });
    assert.equal(resolveWhatsAppConfig({ ...env, TWILIO_AUTH_TOKEN: "" }), null);
    assert.equal(resolveWhatsAppConfig({ ...env, WHATSAPP_FROM: "" }), null);
  });

  it("mock needs nothing and never leaks secrets to the UI description", () => {
    assert.equal(resolveWhatsAppConfig({ WHATSAPP_PROVIDER: "mock" })?.provider, "mock");
    assert.deepEqual(describeWhatsAppConfig({ WHATSAPP_PROVIDER: "twilio", TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", WHATSAPP_FROM: "1" }), { enabled: true, provider: "twilio" });
  });

  it("picks the template by kind and language", () => {
    const env = { WHATSAPP_TEMPLATE_APPOINTMENT: "HXany", WHATSAPP_TEMPLATE_APPOINTMENT_HI: "HXhi", WHATSAPP_TEMPLATE_RECALL: "  " };
    assert.equal(whatsAppTemplateFor("appointment", "hi", env), "HXhi");
    assert.equal(whatsAppTemplateFor("appointment", "en", env), "HXany");
    assert.equal(whatsAppTemplateFor("recall", "en", env), null);
    assert.equal(whatsAppTemplateFor("followup", "en", env), null);
  });
});

describe("mock provider", () => {
  it("is deterministic and sends nothing anywhere", async () => {
    const calls = stubFetch(() => json({}));
    const a = await mockWhatsAppProvider.send({ to: "919876543210", text: "Hello" }, MOCK_CFG);
    const b = await mockWhatsAppProvider.send({ to: "919876543210", text: "Hello" }, MOCK_CFG);
    const c = await mockWhatsAppProvider.send({ to: "919876543211", text: "Hello" }, MOCK_CFG);
    assert.equal(a.messageId, b.messageId);
    assert.notEqual(a.messageId, c.messageId);
    assert.equal(a.status, "sent");
    assert.equal(calls.length, 0);
  });

  it("rejects numbers ending 0000, for testing the failure path", async () => {
    await assert.rejects(mockWhatsAppProvider.send({ to: "919876540000", text: "Hi" }, MOCK_CFG), WhatsAppProviderError);
  });

  it("parses signed webhooks and refuses unsigned or tampered ones", () => {
    const body = JSON.stringify({ events: [{ type: "status", messageId: "m1", status: "delivered" }, { type: "inbound", from: "+91 98765 43210", text: "STOP" }, { type: "bogus" }] });
    const headers = (sig: string) => new Headers({ [MOCK_SIGNATURE_HEADER]: sig });
    assert.deepEqual(mockWhatsAppProvider.parseWebhook({ headers: headers(signMockWebhook(body, "mock-secret")), rawBody: body }, MOCK_CFG), [
      { type: "status", messageId: "m1", status: "delivered" },
      { type: "inbound", from: "919876543210", text: "STOP" },
    ]);
    assert.throws(() => mockWhatsAppProvider.parseWebhook({ headers: new Headers(), rawBody: body }, MOCK_CFG), WebhookVerificationError);
    assert.throws(() => mockWhatsAppProvider.parseWebhook({ headers: headers(signMockWebhook(body, "mock-secret")), rawBody: `${body} ` }, MOCK_CFG), WebhookVerificationError);
  });
});

describe("Twilio adapter (stubbed fetch only)", () => {
  it("posts a free-form message to the documented endpoint with basic auth", async () => {
    const calls = stubFetch(() => json({ sid: "SM123", status: "queued", error_code: null }, 201));
    const result = await twilioWhatsAppProvider.send({ to: "919876543210", text: "नमस्ते", statusCallbackUrl: TWILIO_CFG.webhookUrl }, TWILIO_CFG);
    assert.deepEqual(result, { messageId: "SM123", status: "queued" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.twilio.com/2010-04-01/Accounts/ACtest/Messages.json");
    assert.equal(calls[0].init.method, "POST");
    const headers = calls[0].init.headers as Record<string, string>;
    assert.equal(headers.authorization, `Basic ${Buffer.from("ACtest:secret-token").toString("base64")}`);
    assert.equal(headers["content-type"], "application/x-www-form-urlencoded");
    const form = new URLSearchParams(String(calls[0].init.body));
    assert.equal(form.get("To"), "whatsapp:+919876543210");
    assert.equal(form.get("From"), "whatsapp:+14155238886");
    assert.equal(form.get("Body"), "नमस्ते");
    assert.equal(form.get("StatusCallback"), TWILIO_CFG.webhookUrl);
    assert.equal(form.has("ContentSid"), false);
  });

  it("sends an approved template with numbered variables instead of a body", () => {
    const form = buildSendForm({ to: "919876543210", text: "ignored", template: { id: "HX42", variables: ["Priya", "SmileCare", "-", "Tue, 14 Oct"] } }, TWILIO_CFG);
    assert.equal(form.get("ContentSid"), "HX42");
    assert.deepEqual(JSON.parse(form.get("ContentVariables") ?? ""), { "1": "Priya", "2": "SmileCare", "3": "-", "4": "Tue, 14 Oct" });
    assert.equal(form.has("Body"), false);
    assert.equal(form.has("StatusCallback"), false);
  });

  it("turns Twilio's error answers into provider errors, marking retryable ones", async () => {
    stubFetch(() => json({ code: 63016, message: "Failed to send freeform message because you are outside the allowed window.", status: 400 }, 400));
    await assert.rejects(twilioWhatsAppProvider.send({ to: "919876543210", text: "Hi" }, TWILIO_CFG), (e: unknown) => e instanceof WhatsAppProviderError && e.status === 400 && !e.retryable && /outside the allowed window.*63016/.test(e.message));
    stubFetch(() => json({ code: 20003, message: "Authenticate", status: 401 }, 401));
    await assert.rejects(twilioWhatsAppProvider.send({ to: "919876543210", text: "Hi" }, TWILIO_CFG), /credentials/);
    stubFetch(() => json({}, 503));
    await assert.rejects(twilioWhatsAppProvider.send({ to: "919876543210", text: "Hi" }, TWILIO_CFG), (e: unknown) => e instanceof WhatsAppProviderError && e.retryable);
    globalThis.fetch = (async () => {
      throw new Error("ECONNRESET");
    }) as typeof fetch;
    await assert.rejects(twilioWhatsAppProvider.send({ to: "919876543210", text: "Hi" }, TWILIO_CFG), (e: unknown) => e instanceof WhatsAppProviderError && e.retryable && /ECONNRESET/.test(e.message));
  });

  describe("webhook signatures", () => {
    it("matches Twilio's published example", () => {
      // The example in Twilio's "validating requests" docs (token 12345), as recalled; offline, so not re-fetched.
      const params = new URLSearchParams({ CallSid: "CA1234567890ABCDE", Caller: "+12349013030", Digits: "1234", From: "+12349013030", To: "+18005551212" });
      assert.equal(twilioSignature("12345", "https://mycompany.com/myapp.php?foo=1&bar=2", params), "0/KCTR6DLpKmkAf8muzZqo1nDgQ=");
    });

    it("signs the URL then the parameters sorted by name", () => {
      assert.equal(signedPayload("https://x.test/h", new URLSearchParams("b=2&a=1&c=")), "https://x.test/ha1b2c");
    });

    function signedRequest(fields: Record<string, string>, token = TWILIO_CFG.authToken) {
      const params = new URLSearchParams(fields);
      return { headers: new Headers({ "x-twilio-signature": twilioSignature(token, TWILIO_CFG.webhookUrl as string, params) }), rawBody: params.toString() };
    }

    it("parses delivery callbacks", () => {
      for (const [twilio, ours] of [["queued", "queued"], ["sent", "sent"], ["delivered", "delivered"], ["read", "read"], ["undelivered", "failed"]] as const) {
        const events = twilioWhatsAppProvider.parseWebhook(signedRequest({ MessageSid: "SM1", MessageStatus: twilio, ErrorCode: "63024" }), TWILIO_CFG);
        assert.equal(events.length, 1);
        assert.equal(events[0].type, "status");
        if (events[0].type === "status") {
          assert.equal(events[0].messageId, "SM1");
          assert.equal(events[0].status, ours);
          assert.equal(events[0].error, ours === "failed" ? "Twilio error 63024" : undefined);
        }
      }
    });

    it("parses an inbound reply and ignores states that say nothing about delivery", () => {
      assert.deepEqual(twilioWhatsAppProvider.parseWebhook(signedRequest({ MessageSid: "SM2", From: "whatsapp:+919876543210", To: "whatsapp:+14155238886", Body: "STOP" }), TWILIO_CFG), [
        { type: "inbound", from: "919876543210", text: "STOP", messageId: "SM2" },
      ]);
      assert.deepEqual(twilioWhatsAppProvider.parseWebhook(signedRequest({ MessageSid: "SM3", MessageStatus: "receiving" }), TWILIO_CFG), []);
    });

    it("refuses a wrong, missing or tampered signature, and any call when the webhook URL is unknown", () => {
      assert.throws(() => twilioWhatsAppProvider.parseWebhook(signedRequest({ MessageSid: "SM1", MessageStatus: "read" }, "other-token"), TWILIO_CFG), WebhookVerificationError);
      assert.throws(() => twilioWhatsAppProvider.parseWebhook({ headers: new Headers(), rawBody: "MessageSid=SM1&MessageStatus=read" }, TWILIO_CFG), WebhookVerificationError);
      const good = signedRequest({ MessageSid: "SM1", MessageStatus: "delivered" });
      assert.throws(() => twilioWhatsAppProvider.parseWebhook({ ...good, rawBody: "MessageSid=SM1&MessageStatus=read" }, TWILIO_CFG), WebhookVerificationError);
      assert.throws(() => twilioWhatsAppProvider.parseWebhook(good, { ...TWILIO_CFG, webhookUrl: undefined }), WebhookVerificationError);
    });
  });
});

describe("sending through the API", () => {
  // The store stamps rows with the real clock, so the cooldown tests run on it too.
  const NOW = new Date();
  const input = (phone: string, name = "Priya Sharma", consent: "confirmed" | "unknown" = "confirmed") => {
    const r = validateContactInput({ name, phone, consent, treatment: "checkup", followUpOn: "2026-10-14" });
    assert.ok(r.ok);
    return r.value;
  };

  async function setup(overrides: Partial<SendViaApiDeps> = {}, contact: Partial<{ phone: string; consent: "confirmed" | "unknown" }> = {}) {
    const store = new MemoryRetentionStore();
    const c = await store.createContact("w1", input(contact.phone ?? "9876543210", "Priya Sharma", contact.consent), "en");
    const deps: SendViaApiDeps = { store, workspaceId: "w1", clinic: "SmileCare", timeZone: "Asia/Kolkata", ruleset: "none", provider: mockWhatsAppProvider, cfg: MOCK_CFG, templateId: null, now: NOW, ...overrides };
    const send = (kind: OutreachKind = "followup", message = "Hello Priya, your follow-up is due. Please reply with a time that suits you.") => sendViaApi(deps, { contactId: c.id, kind, language: "en", message });
    const history = () => store.listOutreach("w1", new Date(0));
    return { store, contact: c, deps, send, history };
  }

  it("sends to a consenting contact and records the attempt", async () => {
    const { send, history } = await setup();
    const result = await send();
    assert.equal(result?.outcome, "sent");
    const [row] = await history();
    assert.equal(row.channel, "whatsapp-api");
    assert.equal(row.status, "sent");
    assert.equal(row.provider, "mock");
    assert.match(row.providerMessageId ?? "", /^mock_wa_/);
    assert.equal(row.error, null);
    assert.equal(row.message, "Hello Priya, your follow-up is due. Please reply with a time that suits you.");
  });

  it("hands the provider the number, text and the status callback URL", async () => {
    const seen: unknown[] = [];
    const spy: WhatsAppProvider = { ...mockWhatsAppProvider, async send(req, cfg) { seen.push(req); return mockWhatsAppProvider.send(req, cfg); } };
    const { send } = await setup({ provider: spy, cfg: { ...MOCK_CFG, webhookUrl: "https://x.test/api/retention/webhook" } });
    await send();
    assert.deepEqual(seen, [{ to: "919876543210", text: "Hello Priya, your follow-up is due. Please reply with a time that suits you.", statusCallbackUrl: "https://x.test/api/retention/webhook" }]);
  });

  it("never sends without recorded consent, and records the blocked attempt", async () => {
    const { send, history } = await setup({}, { consent: "unknown" });
    const result = await send();
    assert.equal(result?.outcome, "blocked");
    assert.equal(result?.outcome === "blocked" && result.reason, "no-consent");
    const [row] = await history();
    assert.equal(row.status, "blocked");
    assert.equal(row.channel, "whatsapp-api");
    assert.match(row.error ?? "", /^no-consent:/);
    assert.equal(row.providerMessageId, null);
  });

  it("never messages an opted-out contact, even with consent on record", async () => {
    const { send, store, contact, history } = await setup();
    await store.updateContact("w1", contact.id, { optedOut: true });
    const result = await send();
    assert.equal(result?.outcome === "blocked" && result.reason, "opted-out");
    assert.equal((await history())[0].status, "blocked");
    assert.equal((await history()).some((o) => o.providerMessageId), false);
  });

  it("respects the cooldown per kind, across channels", async () => {
    const { send, store, contact } = await setup();
    assert.equal((await send("followup"))?.outcome, "sent");
    const again = await send("followup");
    assert.equal(again?.outcome === "blocked" && again.reason, "cooldown");
    // A different kind is its own cooldown.
    assert.equal((await send("recall"))?.outcome, "sent");
    // A wa.me link opened by the owner counts too.
    const { send: send2, store: store2, contact: c2 } = await setup();
    await store2.recordOutreach("w1", { contactId: c2.id, kind: "followup", language: "en", message: "x" });
    assert.equal((await send2("followup"))?.outcome, "blocked");
    void store;
    void contact;
  });

  it("allows the next message once the cooldown has passed", async () => {
    const { send, deps } = await setup();
    assert.equal((await send("appointment"))?.outcome, "sent");
    deps.now = new Date(NOW.getTime() + (COOLDOWN_HOURS.appointment + 1) * 3_600_000);
    assert.equal((await send("appointment"))?.outcome, "sent");
  });

  it("blocks text that breaks advertising rules when the workspace has a ruleset", async () => {
    const { send, history } = await setup({ ruleset: "nmc-india" });
    const bad = await send("recall", "Hello Priya, book a free consultation with the best doctor in town!");
    assert.equal(bad?.outcome === "blocked" && bad.reason, "compliance");
    assert.match(bad?.outcome === "blocked" ? bad.detail : "", /free consultation/i);
    assert.equal((await history())[0].status, "blocked");
    // Plain service wording passes, and the blocked attempt did not start a cooldown.
    assert.equal((await send("recall", "Hello Priya, it has been a while since your last visit. Reply with a convenient time and we will arrange it."))?.outcome, "sent");
  });

  it("does not check advertising rules for a workspace without a ruleset", async () => {
    const { send } = await setup({ ruleset: "none" });
    assert.equal((await send("recall", "Free consultation this week!"))?.outcome, "sent");
  });

  it("records a provider failure, and a failed send does not hold the person back", async () => {
    const { send, history } = await setup({}, { phone: "9876540000" });
    const result = await send();
    assert.equal(result?.outcome, "failed");
    const [row] = await history();
    assert.equal(row.status, "failed");
    assert.match(row.error ?? "", /not on WhatsApp/);
    assert.equal(row.providerMessageId, null);
    assert.equal((await send())?.outcome, "failed", "retry is allowed (and fails the same way): failed attempts are not a cooldown");
    assert.equal((await history()).length, 2);
  });

  it("holds the cooldown while a send is still pending, so a double tap cannot message twice", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    let sends = 0;
    const slow: WhatsAppProvider = { ...mockWhatsAppProvider, async send(req, cfg) { sends++; await gate; return mockWhatsAppProvider.send(req, cfg); } };
    const { send } = await setup({ provider: slow });
    const first = send();
    await new Promise((r) => setTimeout(r, 5));
    const second = await send();
    assert.equal(second?.outcome === "blocked" && second.reason, "cooldown");
    release();
    assert.equal((await first)?.outcome, "sent");
    assert.equal(sends, 1);
  });

  it("sends the approved template, with variables, instead of the edited text", async () => {
    const seen: { template?: { id: string; variables: string[] } }[] = [];
    const spy: WhatsAppProvider = { ...mockWhatsAppProvider, async send(req, cfg) { seen.push(req); return mockWhatsAppProvider.send(req, cfg); } };
    const { send, history } = await setup({ provider: spy, templateId: "HX99" });
    const result = await send("followup", "my own edited wording");
    assert.equal(result?.outcome === "sent" && result.usedTemplate, true);
    assert.deepEqual(seen[0].template, { id: "HX99", variables: ["Priya", "SmileCare", "checkup", "Wed, 14 Oct"] });
    assert.match((await history())[0].message, /^Hello Priya, this is SmileCare\. Your follow-up for checkup is due/);
  });

  it("fills empty template variables with a dash", async () => {
    const { contact } = await setup();
    assert.deepEqual(templateVariables("recall", { ...contact, treatment: "" } as RetentionContact, "en", "SmileCare", "Asia/Kolkata"), ["Priya", "SmileCare", "-", "-"]);
  });

  it("treats another workspace's contact as not found, and records nothing", async () => {
    const { deps, contact, history } = await setup();
    assert.equal(await sendViaApi({ ...deps, workspaceId: "w2" }, { contactId: contact.id, kind: "followup", language: "en", message: "Hi" }), null);
    assert.equal((await history()).length, 0);
  });

  it("keeps phase 0 unchanged: a wa.me record is an opened link, and failed or blocked API rows leave the daily list alone", async () => {
    const { store, contact, send } = await setup({}, { consent: "unknown" });
    const link = await store.recordOutreach("w1", { contactId: contact.id, kind: "followup", language: "en", message: "x" });
    assert.equal(link?.channel, "whatsapp-link");
    assert.equal(link?.status, "opened");
    const c = (await store.getContact("w1", contact.id)) as RetentionContact;
    const history = () => store.listOutreach("w1", new Date(0));
    const list = async () => buildDueList([c], await history(), { now: NOW, timeZone: "Asia/Kolkata", clinic: "SmileCare" });
    assert.equal((await list()).length, 0, "the opened link starts the cooldown");

    const fresh = await setup({}, { consent: "unknown" });
    await fresh.send(); // blocked: no consent
    const c2 = (await fresh.store.getContact("w1", fresh.contact.id)) as RetentionContact;
    assert.equal(buildDueList([c2], await fresh.history(), { now: NOW, timeZone: "Asia/Kolkata", clinic: "SmileCare" }).length, 1, "a blocked attempt leaves them on the list");
    void send;
  });
});

describe("webhook events", () => {
  async function sentMessage() {
    const store = new MemoryRetentionStore();
    const r = validateContactInput({ name: "Priya", phone: "9876543210", consent: "confirmed" });
    assert.ok(r.ok);
    const contact = await store.createContact("w1", r.value, "en");
    const deps: SendViaApiDeps = { store, workspaceId: "w1", clinic: "C", timeZone: "Asia/Kolkata", ruleset: "none", provider: mockWhatsAppProvider, cfg: MOCK_CFG, templateId: null };
    const result = await sendViaApi(deps, { contactId: contact.id, kind: "followup", language: "en", message: "Hello" });
    assert.equal(result?.outcome, "sent");
    return { store, contact, messageId: result?.outcome === "sent" ? (result.outreach.providerMessageId as string) : "" };
  }
  const rows = (store: MemoryRetentionStore) => store.listOutreach("w1", new Date(0));

  it("moves a message through delivered and read, ignoring late or repeated callbacks", async () => {
    const { store, messageId } = await sentMessage();
    const apply = (status: "queued" | "sent" | "delivered" | "read" | "failed") => applyWebhookEvents(store, mockWhatsAppProvider, [{ type: "status", messageId, status }]);
    assert.equal((await apply("delivered")).statusUpdates, 1);
    assert.equal((await apply("sent")).statusUpdates, 0);
    assert.equal((await apply("delivered")).statusUpdates, 0);
    assert.equal((await apply("read")).statusUpdates, 1);
    assert.equal((await apply("failed")).statusUpdates, 0);
    assert.equal((await rows(store))[0].status, "read");
  });

  it("records a failed delivery with its reason, which then frees the person for another try", async () => {
    const { store, messageId, contact } = await sentMessage();
    await applyWebhookEvents(store, mockWhatsAppProvider, [{ type: "status", messageId, status: "failed", error: "Twilio error 63024" }]);
    const [row] = await rows(store);
    assert.equal(row.status, "failed");
    assert.equal(row.error, "Twilio error 63024");
    const c = (await store.getContact("w1", contact.id)) as RetentionContact;
    assert.equal(buildDueList([{ ...c, followUpOn: "2026-10-01" }], [row], { now: new Date(), timeZone: "Asia/Kolkata", clinic: "C" }).length, 1);
  });

  it("ignores callbacks for messages it does not know", async () => {
    const { store } = await sentMessage();
    assert.equal((await applyWebhookEvents(store, mockWhatsAppProvider, [{ type: "status", messageId: "SM-unknown", status: "read" }])).statusUpdates, 0);
  });

  it("opts the sender out on STOP, in every workspace, and not on ordinary replies", async () => {
    const { store, contact } = await sentMessage();
    const r = validateContactInput({ name: "Priya (other clinic)", phone: "9876543210", consent: "confirmed" });
    assert.ok(r.ok);
    const other = await store.createContact("w2", r.value, "en");
    const bystander = await store.createContact("w1", { ...r.value, name: "Someone else", phone: "919876543299" }, "en");

    const thanks = await applyWebhookEvents(store, mockWhatsAppProvider, [{ type: "inbound", from: "919876543210", text: "Thanks, see you" }]);
    assert.equal(thanks.optedOut, 0);
    assert.equal((await store.getContact("w1", contact.id))?.optedOutAt, null);

    const stop = await applyWebhookEvents(store, mockWhatsAppProvider, [{ type: "inbound", from: "919876543210", text: " stop " }]);
    assert.equal(stop.optedOut, 2);
    assert.ok((await store.getContact("w1", contact.id))?.optedOutAt);
    assert.ok((await store.getContact("w2", other.id))?.optedOutAt);
    assert.equal((await store.getContact("w1", bystander.id))?.optedOutAt, null);

    // Repeating it changes nothing, and the contact can no longer be sent to.
    assert.equal((await applyWebhookEvents(store, mockWhatsAppProvider, [{ type: "inbound", from: "919876543210", text: "STOP" }])).optedOut, 0);
    const blocked = await sendViaApi(
      { store, workspaceId: "w1", clinic: "C", timeZone: "Asia/Kolkata", ruleset: "none", provider: mockWhatsAppProvider, cfg: MOCK_CFG, templateId: null, now: new Date(Date.now() + 90 * 24 * 3_600_000) },
      { contactId: contact.id, kind: "followup", language: "en", message: "Hello" },
    );
    assert.equal(blocked?.outcome === "blocked" && blocked.reason, "opted-out");
  });
});
