/**
 * WhatsApp marketing: the Meta Cloud API client against stubbed fetch (it has never talked to the live API),
 * error mapping for the retry rules, token secrecy, the offline mock, config, and the connection service.
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createMetaCloudClient, buildTemplatePayload, exchangeSignupCode, parseTemplate } from "../src/lib/whatsapp/cloud/meta";
import { createMockCloudClient, MOCK_TEMPLATES } from "../src/lib/whatsapp/cloud/mock";
import { describeMarketingConfig, resolveMarketingConfig } from "../src/lib/whatsapp/cloud";
import { CloudError, type CloudClient, type CloudCredentials } from "../src/lib/whatsapp/cloud/types";
import { connectAccount, ConnectionError, disconnectAccount, syncTemplates } from "../src/lib/whatsapp/connection";
import { loadCredentials, openToken, sealToken } from "../src/lib/whatsapp/credentials";
import { classifyFailure } from "../src/lib/whatsapp/errors";
import { MemoryWaStore } from "../src/lib/whatsapp/memory-store";

const TOKEN = "EAAB-super-secret-token-1234567890";
const CREDS: CloudCredentials = { accessToken: TOKEN, phoneNumberId: "1055550001", wabaId: "2055550002" };

const realFetch = globalThis.fetch;
const realKey = process.env.WHATSAPP_TOKEN_KEY;
beforeEach(() => {
  process.env.WHATSAPP_TOKEN_KEY = "test-whatsapp-key-for-unit-tests";
});
afterEach(() => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.WHATSAPP_TOKEN_KEY;
  else process.env.WHATSAPP_TOKEN_KEY = realKey;
});

function stubFetch(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return respond(String(url), init ?? {});
  }) as typeof fetch;
  return calls;
}
const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function failureOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (err) {
    assert.ok(err instanceof CloudError, "expected a CloudError");
    return err.failure;
  }
  assert.fail("expected the call to fail");
}

describe("template payload", () => {
  it("builds Meta's documented template message with a media header and body parameters", () => {
    const p = buildTemplatePayload({ to: "919876543210", templateName: "festival_offer", language: "en", bodyValues: ["Priya", "20% off"], headerMedia: { format: "IMAGE", url: "https://cdn.example.com/o.jpg" } });
    assert.deepEqual(p, {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "919876543210",
      type: "template",
      template: {
        name: "festival_offer",
        language: { code: "en" },
        components: [
          { type: "header", parameters: [{ type: "image", image: { link: "https://cdn.example.com/o.jpg" } }] },
          { type: "body", parameters: [{ type: "text", text: "Priya" }, { type: "text", text: "20% off" }] },
        ],
      },
    });
  });

  it("omits components when the template has no variables or media", () => {
    const p = buildTemplatePayload({ to: "919876543210", templateName: "hello", language: "hi", bodyValues: [] });
    assert.deepEqual(p.template, { name: "hello", language: { code: "hi" } });
  });
});

describe("Meta client: send", () => {
  it("posts to the phone number's messages endpoint with a bearer token and returns the wamid", async () => {
    const calls = stubFetch(() => jsonRes({ messaging_product: "whatsapp", contacts: [{ input: "919876543210", wa_id: "919876543210" }], messages: [{ id: "wamid.ABC" }] }));
    const client = createMetaCloudClient({ version: "v23.0" });
    const r = await client.sendTemplate(CREDS, { to: "919876543210", templateName: "hello", language: "en", bodyValues: ["Priya"] });
    assert.equal(r.messageId, "wamid.ABC");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://graph.facebook.com/v23.0/1055550001/messages");
    assert.equal(calls[0].init.method, "POST");
    const headers = calls[0].init.headers as Record<string, string>;
    assert.equal(headers.authorization, `Bearer ${TOKEN}`);
    assert.equal(JSON.parse(String(calls[0].init.body)).template.name, "hello");
    assert.equal(calls[0].url.includes(TOKEN), false, "the token is never in the URL");
  });

  it("adds appsecret_proof when the app secret is configured", async () => {
    const calls = stubFetch(() => jsonRes({ messages: [{ id: "wamid.1" }] }));
    await createMetaCloudClient({ appSecret: "app-secret" }).sendTemplate(CREDS, { to: "919876543210", templateName: "h", language: "en", bodyValues: [] });
    const proof = new URL(calls[0].url).searchParams.get("appsecret_proof");
    assert.equal(proof, createHmac("sha256", "app-secret").update(TOKEN).digest("hex"));
  });

  it("maps a rejected message to a permanent failure with Meta's code", async () => {
    stubFetch(() => jsonRes({ error: { message: "Message undeliverable", code: 131026, type: "OAuthException" } }, 400));
    const f = await failureOf(createMetaCloudClient().sendTemplate(CREDS, { to: "919876543210", templateName: "h", language: "en", bodyValues: [] }));
    assert.equal(f.code, 131026);
    assert.equal(f.hadErrorBody, true);
    assert.equal(classifyFailure(f), "permanent");
  });

  it("maps throttling and outages with an error body to transient", async () => {
    stubFetch(() => jsonRes({ error: { message: "Too many messages", code: 130429 } }, 400));
    assert.equal(classifyFailure(await failureOf(createMetaCloudClient().sendTemplate(CREDS, { to: "1", templateName: "h", language: "en", bodyValues: [] }))), "transient");
    stubFetch(() => jsonRes({ error: { message: "Service unavailable", code: 131016 } }, 503));
    assert.equal(classifyFailure(await failureOf(createMetaCloudClient().sendTemplate(CREDS, { to: "1", templateName: "h", language: "en", bodyValues: [] }))), "transient");
    stubFetch(() => jsonRes({ error: { message: "Slow down" } }, 429));
    assert.equal(classifyFailure(await failureOf(createMetaCloudClient().sendTemplate(CREDS, { to: "1", templateName: "h", language: "en", bodyValues: [] }))), "transient");
  });

  it("treats a dropped connection, an unreadable 5xx and a missing message id as unknown outcomes", async () => {
    globalThis.fetch = (async () => {
      throw new Error("socket hang up");
    }) as typeof fetch;
    const req = { to: "1", templateName: "h", language: "en", bodyValues: [] };
    assert.equal(classifyFailure(await failureOf(createMetaCloudClient().sendTemplate(CREDS, req))), "unknown");
    stubFetch(() => new Response("<html>Bad gateway</html>", { status: 502 }));
    assert.equal(classifyFailure(await failureOf(createMetaCloudClient().sendTemplate(CREDS, req))), "unknown");
    stubFetch(() => jsonRes({ messages: [] }));
    assert.equal(classifyFailure(await failureOf(createMetaCloudClient().sendTemplate(CREDS, req))), "unknown");
  });

  it("never leaks the access token in an error message", async () => {
    stubFetch(() => jsonRes({ error: { message: `Invalid OAuth access token ${TOKEN}`, code: 190 } }, 401));
    const f = await failureOf(createMetaCloudClient().sendTemplate(CREDS, { to: "1", templateName: "h", language: "en", bodyValues: [] }));
    assert.equal(f.message.includes(TOKEN), false);
    assert.match(f.message, /redacted/);
    globalThis.fetch = (async () => {
      throw new Error(`connect failed for ${TOKEN}`);
    }) as typeof fetch;
    const g = await failureOf(createMetaCloudClient().sendTemplate(CREDS, { to: "1", templateName: "h", language: "en", bodyValues: [] }));
    assert.equal(g.message.includes(TOKEN), false);
  });
});

describe("Meta client: account and templates", () => {
  it("validates the connection and reads the phone number details", async () => {
    const calls = stubFetch(() => jsonRes({ display_phone_number: "+91 98765 43210", verified_name: "Priya Sweets", quality_rating: "GREEN", id: "1055550001" }));
    const info = await createMetaCloudClient().validateConnection(CREDS);
    assert.deepEqual(info, { displayPhone: "+91 98765 43210", verifiedName: "Priya Sweets", qualityRating: "GREEN" });
    assert.match(calls[0].url, /\/1055550001\?fields=display_phone_number%2Cverified_name%2Cquality_rating$/);
  });

  it("surfaces a rejected token", async () => {
    stubFetch(() => jsonRes({ error: { message: "Invalid OAuth access token.", code: 190 } }, 401));
    const f = await failureOf(createMetaCloudClient().validateConnection(CREDS));
    assert.equal(f.code, 190);
  });

  it("subscribes the app to the account's webhooks", async () => {
    const calls = stubFetch(() => jsonRes({ success: true }));
    await createMetaCloudClient().subscribeApp(CREDS);
    assert.match(calls[0].url, /\/2055550002\/subscribed_apps$/);
    assert.equal(calls[0].init.method, "POST");
  });

  it("parses templates and pages by cursor without following paging.next (it embeds a token)", async () => {
    let page = 0;
    const calls = stubFetch((url) => {
      page++;
      if (page === 1) {
        assert.equal(new URL(url).searchParams.get("after"), null);
        return jsonRes({
          data: [
            { name: "festival_offer", language: "en", category: "MARKETING", status: "APPROVED", components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "Hi {{1}}, {{2}}" }, { type: "FOOTER", text: "Reply STOP" }] },
          ],
          paging: { cursors: { after: "CUR1" }, next: `https://graph.facebook.com/next?access_token=${TOKEN}` },
        });
      }
      assert.equal(new URL(url).searchParams.get("after"), "CUR1");
      return jsonRes({ data: [{ name: "plain", language: "hi", category: "UTILITY", status: "PENDING", components: [{ type: "BODY", text: "Hello" }] }, { language: "en" }] });
    });
    const list = await createMetaCloudClient().listTemplates(CREDS);
    assert.equal(calls.length, 2);
    assert.deepEqual(list.map((t) => [t.name, t.language, t.status, t.headerFormat, t.bodyVariables]), [["festival_offer", "en", "APPROVED", "IMAGE", 2], ["plain", "hi", "PENDING", "NONE", 0]]);
    assert.equal(list[0].footer, "Reply STOP");
    assert.equal(calls.some((c) => c.url.includes(TOKEN)), false);
  });

  it("parseTemplate ignores entries without a name or language and defaults sensibly", () => {
    assert.equal(parseTemplate({ language: "en" }), null);
    assert.equal(parseTemplate({ name: "x" }), null);
    assert.equal(parseTemplate({ name: "x", language: "en" })?.status, "PENDING");
  });

  it("exchanges an Embedded Signup code for a token server-side", async () => {
    const calls = stubFetch(() => jsonRes({ access_token: "BIZ-TOKEN" }));
    assert.equal(await exchangeSignupCode({ code: "CODE", appId: "123", appSecret: "shh" }), "BIZ-TOKEN");
    const u = new URL(calls[0].url);
    assert.equal(u.pathname, "/v23.0/oauth/access_token");
    assert.equal(u.searchParams.get("code"), "CODE");
    stubFetch(() => jsonRes({ error: { message: "bad code", code: 100 } }, 400));
    await assert.rejects(() => exchangeSignupCode({ code: "x", appId: "1", appSecret: "s" }), CloudError);
  });
});

describe("mock client", () => {
  it("connects, lists templates and sends without touching the network", async () => {
    stubFetch(() => assert.fail("the mock must not use the network"));
    const client = createMockCloudClient();
    assert.equal((await client.validateConnection(CREDS)).verifiedName, "Mock Business");
    assert.equal((await client.listTemplates(CREDS)).length, MOCK_TEMPLATES.length);
    const r = await client.sendTemplate(CREDS, { to: "919876543210", templateName: "new_arrivals", language: "en", bodyValues: ["Priya"] });
    assert.match(r.messageId, /^wamid\.mock_/);
  });

  it("simulates an undeliverable number and a throttled one", async () => {
    const client = createMockCloudClient();
    const req = { templateName: "new_arrivals", language: "en", bodyValues: ["x"] };
    assert.equal(classifyFailure(await failureOf(client.sendTemplate(CREDS, { to: "919876540000", ...req }))), "permanent");
    assert.equal(classifyFailure(await failureOf(client.sendTemplate(CREDS, { to: "919876540429", ...req }))), "transient");
  });
});

describe("config", () => {
  it("is off unless a provider is named", () => {
    assert.equal(resolveMarketingConfig({}), null);
    assert.equal(resolveMarketingConfig({ WHATSAPP_MARKETING_PROVIDER: "twilio" }), null);
    assert.deepEqual(describeMarketingConfig({}), { provider: null, webhookReady: false, embeddedSignupReady: false });
  });

  it("meta needs its own app secret and verify token; mock brings development defaults", () => {
    const meta = describeMarketingConfig({ WHATSAPP_MARKETING_PROVIDER: "meta" });
    assert.deepEqual(meta, { provider: "meta", webhookReady: false, embeddedSignupReady: false });
    const full = describeMarketingConfig({ WHATSAPP_MARKETING_PROVIDER: "meta", META_APP_ID: "1", META_APP_SECRET: "s", META_WEBHOOK_VERIFY_TOKEN: "v" });
    assert.deepEqual(full, { provider: "meta", webhookReady: true, embeddedSignupReady: true });
    assert.equal(describeMarketingConfig({ WHATSAPP_MARKETING_PROVIDER: "mock" }).webhookReady, true);
    assert.equal(JSON.stringify(full).includes("\"s\""), false, "secrets are never described");
  });
});

/** A client that behaves as scripted, for the connection service. */
function fakeClient(over: Partial<CloudClient> = {}): CloudClient {
  return {
    provider: "meta",
    validateConnection: async () => ({ displayPhone: "+91 98765 43210", verifiedName: "Priya Sweets", qualityRating: "GREEN" }),
    subscribeApp: async () => {},
    listTemplates: async () => MOCK_TEMPLATES.map((t) => ({ ...t })),
    sendTemplate: async () => ({ messageId: "wamid.x", raw: {} }),
    sendText: async () => ({ messageId: "wamid.t", raw: {} }),
    ...over,
  };
}

describe("credentials", () => {
  it("round-trips a token for its workspace and refuses it in another", () => {
    const sealed = sealToken("ws-a", TOKEN);
    assert.equal(sealed.includes(TOKEN), false);
    assert.equal(openToken("ws-a", sealed), TOKEN);
    assert.throws(() => openToken("ws-b", sealed), /could not be decrypted/);
  });

  it("refuses to seal without a key", () => {
    delete process.env.WHATSAPP_TOKEN_KEY;
    assert.throws(() => sealToken("ws-a", TOKEN), /WHATSAPP_TOKEN_KEY/);
  });
});

describe("connection service", () => {
  const input = { wabaId: "2055550002", phoneNumberId: "1055550001", accessToken: TOKEN };

  it("connects: stores the token encrypted, writes an audit entry without it, syncs templates", async () => {
    const store = new MemoryWaStore();
    const r = await connectAccount({ store, client: fakeClient(), workspaceId: "ws-a", actorId: "u1" }, input);
    assert.equal(r.account.status, "connected");
    assert.equal(r.account.verifiedName, "Priya Sweets");
    assert.equal(r.templates.length, MOCK_TEMPLATES.length);
    assert.deepEqual(r.warnings, []);
    const sealed = await store.getAccountSecret("ws-a");
    assert.ok(sealed && !sealed.includes(TOKEN));
    assert.equal(JSON.stringify(r).includes(TOKEN), false);
    const audit = await store.listAudit("ws-a");
    assert.equal(audit[0].action, "account.connect");
    assert.equal(JSON.stringify(audit).includes(TOKEN), false);
    assert.deepEqual(await loadCredentials(store, "ws-a"), CREDS);
    assert.equal(await loadCredentials(store, "ws-b"), null);
  });

  it("saves nothing when Meta rejects the token", async () => {
    const store = new MemoryWaStore();
    const client = fakeClient({
      validateConnection: async () => {
        throw new CloudError({ httpStatus: 401, code: 190, message: "Invalid OAuth access token.", hadErrorBody: true });
      },
    });
    await assert.rejects(() => connectAccount({ store, client, workspaceId: "ws-a", actorId: "u1" }, input), (e: unknown) => e instanceof ConnectionError && /did not accept/.test(e.message) && e.status === 422);
    assert.equal(await store.getAccount("ws-a"), null);
  });

  it("rejects malformed ids and short tokens before calling Meta", async () => {
    const store = new MemoryWaStore();
    const client = fakeClient({ validateConnection: async () => assert.fail("must not be called") });
    const deps = { store, client, workspaceId: "ws-a", actorId: null };
    await assert.rejects(() => connectAccount(deps, { ...input, wabaId: "abc" }), ConnectionError);
    await assert.rejects(() => connectAccount(deps, { ...input, phoneNumberId: "+919876543210" }), ConnectionError);
    await assert.rejects(() => connectAccount(deps, { ...input, accessToken: "short" }), ConnectionError);
  });

  it("stays connected but warns when webhook subscription or template sync fails", async () => {
    const store = new MemoryWaStore();
    const client = fakeClient({
      subscribeApp: async () => {
        throw new CloudError({ message: "nope", hadErrorBody: true });
      },
      listTemplates: async () => {
        throw new CloudError({ message: "boom", hadErrorBody: true, httpStatus: 500 });
      },
    });
    const r = await connectAccount({ store, client, workspaceId: "ws-a", actorId: "u1" }, input);
    assert.equal(r.account.status, "connected");
    assert.equal(r.warnings.length, 2);
  });

  it("a phone number can be connected to only one workspace", async () => {
    const store = new MemoryWaStore();
    await connectAccount({ store, client: fakeClient(), workspaceId: "ws-a", actorId: null }, input);
    await assert.rejects(() => connectAccount({ store, client: fakeClient(), workspaceId: "ws-b", actorId: null }, input), /already connected to another workspace/);
  });

  it("an expired token marks the account invalid on the next sync", async () => {
    const store = new MemoryWaStore();
    await connectAccount({ store, client: fakeClient(), workspaceId: "ws-a", actorId: null }, input);
    const client = fakeClient({
      listTemplates: async () => {
        throw new CloudError({ httpStatus: 401, code: 190, message: "Session has expired", hadErrorBody: true });
      },
    });
    await assert.rejects(() => syncTemplates({ store, client, workspaceId: "ws-a" }), ConnectionError);
    assert.equal((await store.getAccount("ws-a"))?.status, "invalid");
    assert.equal(await loadCredentials(store, "ws-a"), null, "an invalid account is not used for sending");
  });

  it("sync without an account is a clear 409; disconnect removes the account and audits it", async () => {
    const store = new MemoryWaStore();
    await assert.rejects(() => syncTemplates({ store, client: fakeClient(), workspaceId: "ws-a" }), (e: unknown) => e instanceof ConnectionError && e.status === 409);
    await connectAccount({ store, client: fakeClient(), workspaceId: "ws-a", actorId: "u1" }, input);
    await disconnectAccount({ store, workspaceId: "ws-a", actorId: "u1" });
    assert.equal(await store.getAccount("ws-a"), null);
    assert.equal((await store.listAudit("ws-a"))[0].action, "account.disconnect");
  });
});
