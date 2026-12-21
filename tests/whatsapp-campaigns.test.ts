/**
 * WhatsApp marketing: the campaign engine. Draft validation, preview and cost estimate, launch and schedule
 * (nothing is sent inside the launch call), eligibility at enqueue and again at send time, exactly-once sending
 * under concurrent workers, retries only where they are safe, permanent and unknown failures, account problems
 * pausing a campaign, cancel, and bounded batches.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { cancelCampaign, CampaignError, createDraft, deleteDraft, launchCampaign, previewCampaign, resumeCampaign, updateDraft, type CampaignDeps } from "../src/lib/whatsapp/campaigns";
import { createMockCloudClient } from "../src/lib/whatsapp/cloud/mock";
import { CloudError, type CloudClient, type SendTemplateRequest } from "../src/lib/whatsapp/cloud/types";
import { sealToken } from "../src/lib/whatsapp/credentials";
import { MemoryWaStore } from "../src/lib/whatsapp/memory-store";
import { resolvePricing } from "../src/lib/whatsapp/pricing";
import { processDueWork, STALE_SENDING_MS } from "../src/lib/whatsapp/processor";
import type { WaContactInput } from "../src/lib/whatsapp/types";
import { validateContactInput } from "../src/lib/whatsapp/validate";

const A = "ws-a";
const B = "ws-b";
const realKey = process.env.WHATSAPP_TOKEN_KEY;
beforeEach(() => {
  process.env.WHATSAPP_TOKEN_KEY = "test-whatsapp-key-for-unit-tests";
});
afterEach(() => {
  if (realKey === undefined) delete process.env.WHATSAPP_TOKEN_KEY;
  else process.env.WHATSAPP_TOKEN_KEY = realKey;
});

function contactInput(over: Partial<WaContactInput> = {}): Required<WaContactInput> {
  const r = validateContactInput({ name: "Priya Sharma", phone: "9876543210", consentStatus: "opted_in", consentSource: "signup form", ...over });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

/** A client that records every send and answers as scripted. */
function scriptedClient(script: (req: SendTemplateRequest, call: number) => string | Error = (_r, n) => `wamid.${n}`) {
  const sends: SendTemplateRequest[] = [];
  const client: CloudClient = {
    provider: "meta",
    validateConnection: async () => ({ displayPhone: "", verifiedName: "", qualityRating: null }),
    subscribeApp: async () => {},
    listTemplates: async () => [],
    sendTemplate: async (_creds, req) => {
      sends.push(req);
      const out = script(req, sends.length);
      if (out instanceof Error) throw out;
      return { messageId: out, raw: { ok: true } };
    },
    sendText: async () => {
      throw new Error("campaigns never send free-form text");
    },
  };
  return { client, sends };
}

const metaError = (code: number, httpStatus = 400, message = `Meta error ${code}`) => new CloudError({ httpStatus, code, message, hadErrorBody: true });

interface World {
  store: MemoryWaStore;
  deps: CampaignDeps;
  clock: { t: number };
  now: () => Date;
  templateId: string;
  imageTemplateId: string;
}

async function world(ws = A): Promise<World> {
  const store = new MemoryWaStore();
  await store.saveAccount(ws, { provider: "meta", wabaId: "2055550002", phoneNumberId: `10555500${ws.length}${ws}`, displayPhone: "+91 98765 43210", verifiedName: "Shop", qualityRating: "GREEN", secretEnc: sealToken(ws, "EAAB-test-token-1234567890") });
  const base = { category: "MARKETING", status: "APPROVED", headerText: "", footer: "" };
  const [offer, image] = await Promise.all([
    store.syncTemplates(ws, [
      { ...base, name: "new_arrivals", language: "en", headerFormat: "NONE", body: "Hello {{1}}, new arrivals!", bodyVariables: 1 },
      { ...base, name: "festival_offer", language: "en", headerFormat: "IMAGE", body: "Hi {{1}}, {{2}}", bodyVariables: 2 },
      { ...base, name: "pending_one", language: "en", headerFormat: "NONE", body: "Hi {{1}}", bodyVariables: 1, status: "PENDING" },
    ]),
    Promise.resolve(null),
  ]);
  void image;
  // The fake clock starts just after the real time: the in-memory store stamps rows with the real clock, so a fixed date in the
  // past made queued messages look "not due yet" once that date had gone by.
  const clock = { t: Date.now() + 5_000 };
  const now = () => new Date(clock.t);
  return {
    store,
    clock,
    now,
    deps: { store, workspaceId: ws, actorId: "u1", now, pricing: resolvePricing({ WHATSAPP_PRICE_PER_MESSAGE: "0.5", WHATSAPP_PRICE_CURRENCY: "INR" }) },
    templateId: offer.find((t) => t.name === "new_arrivals")!.id,
    imageTemplateId: offer.find((t) => t.name === "festival_offer")!.id,
  };
}

async function addContacts(w: World, phones: string[], over: Partial<WaContactInput> = {}) {
  for (const [i, phone] of phones.entries()) await w.store.createContact(w.deps.workspaceId, contactInput({ phone, name: `Customer ${i + 1}`, ...over }));
}

const firstName = [{ source: "contact.firstName" as const, value: "" }];
const phones = (n: number) => Array.from({ length: n }, (_, i) => `9${String(800000000 + i + 1).padStart(9, "0")}`);

async function draft(w: World, over: Record<string, unknown> = {}) {
  return createDraft(w.deps, { title: "Diwali offer", templateId: w.templateId, variables: firstName, audience: { type: "all" }, ...over });
}

describe("drafts", () => {
  it("saves a valid draft and audits it", async () => {
    const w = await world();
    const c = await draft(w);
    assert.equal(c.status, "draft");
    assert.deepEqual(c.audience, { type: "all" });
    assert.equal((await w.store.listAudit(A))[0].action, "campaign.create");
  });

  it("rejects bad input: title, template, variable count, media, audience", async () => {
    const w = await world();
    await assert.rejects(() => draft(w, { title: " " }), /title/i);
    await assert.rejects(() => draft(w, { templateId: "nope" }), /does not exist/);
    await assert.rejects(() => draft(w, { variables: [] }), /1 variable/);
    await assert.rejects(() => draft(w, { variables: [{ source: "hack", value: "" }] }), /unknown source/);
    await assert.rejects(() => draft(w, { mediaUrl: "http://insecure.example.com/a.jpg" }), /https/);
    await assert.rejects(() => draft(w, { audience: { type: "tags", tags: [] } }), /at least one tag/);
    await assert.rejects(() => draft(w, { audience: { type: "everyone" } }), /Audience/);
  });

  it("a template from another workspace cannot be used", async () => {
    const w = await world();
    const other = await world(B);
    await assert.rejects(() => createDraft(w.deps, { title: "x", templateId: other.templateId, variables: firstName }), /does not exist/);
  });

  it("only drafts can be edited or deleted", async () => {
    const w = await world();
    await addContacts(w, phones(1));
    const c = await draft(w);
    const edited = await updateDraft(w.deps, c.id, { title: "Renamed" });
    assert.equal(edited.title, "Renamed");
    assert.equal(edited.templateId, w.templateId);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    await assert.rejects(() => updateDraft(w.deps, c.id, { title: "x" }), /Only drafts/);
    await assert.rejects(() => deleteDraft(w.deps, c.id), /Only drafts/);
    const d2 = await draft(w);
    await deleteDraft(w.deps, d2.id);
    assert.equal(await w.store.getCampaign(A, d2.id), null);
  });
});

describe("preview and estimate", () => {
  it("counts recipients, explains skips, renders the message and estimates cost", async () => {
    const w = await world();
    await addContacts(w, ["9876543210", "9123456780"]);
    await w.store.createContact(A, contactInput({ phone: "9555500000", name: "No Consent", consentStatus: "unknown", consentSource: "" }));
    await w.store.createContact(A, contactInput({ phone: "9000011111", name: "Stopped", consentStatus: "opted_out", consentSource: "" }));
    const c = await draft(w);
    const p = await previewCampaign(w.deps, c.id);
    assert.equal(p.recipientCount, 2);
    assert.equal(p.renderedBody, "Hello Customer, new arrivals!");
    assert.equal(p.sampleContactName, "Customer 1");
    assert.deepEqual(p.skipped.map((s) => [s.reason, s.count]).sort(), [["no_consent", 1], ["opted_out", 1]]);
    assert.equal(p.estimatedCost, 1);
    assert.equal(p.currency, "INR");
    assert.deepEqual(p.blockers, []);
  });

  it("shows no cost when pricing is not configured", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    const c = await draft(w);
    const p = await previewCampaign({ ...w.deps, pricing: null }, c.id);
    assert.equal(p.estimatedCost, null);
    assert.equal(p.currency, null);
  });

  it("counts contacts missing a template value as skipped, not as recipients", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    await addContacts(w, ["9123456780"], { metadata: { city: "Pune" } });
    const c = await createDraft(w.deps, { title: "City", templateId: w.templateId, variables: [{ source: "contact.meta", value: "city" }] });
    const p = await previewCampaign(w.deps, c.id);
    assert.equal(p.recipientCount, 1);
    assert.deepEqual(p.skipped.map((s) => [s.reason, s.count]), [["missing_variable", 1]]);
  });

  it("reports what blocks a launch", async () => {
    const w = await world();
    const pending = (await w.store.listTemplates(A)).find((t) => t.name === "pending_one")!;
    const c = await createDraft(w.deps, { title: "x", templateId: pending.id, variables: firstName });
    const p = await previewCampaign(w.deps, c.id);
    assert.ok(p.blockers.some((b) => /not approved/.test(b)));
    assert.ok(p.blockers.some((b) => /No contacts/.test(b)));
    const img = await createDraft(w.deps, { title: "img", templateId: w.imageTemplateId, variables: [{ source: "contact.firstName", value: "" }, { source: "literal", value: "20% off" }] });
    assert.ok((await previewCampaign(w.deps, img.id)).blockers.some((b) => /image/.test(b)));
    await w.store.deleteAccount(A);
    assert.ok((await previewCampaign(w.deps, c.id)).blockers.some((b) => /Connect a WhatsApp/.test(b)));
  });
});

describe("launch", () => {
  it("queues recipients without sending anything", async () => {
    const w = await world();
    await addContacts(w, phones(3));
    const c = await draft(w);
    const launched = await launchCampaign(w.deps, c.id, { mode: "now" });
    assert.equal(launched.status, "queued");
    assert.equal(launched.estimatedCost, 1.5);
    const rows = await w.store.listRecipients(A, c.id);
    assert.equal(rows.length, 3);
    assert.ok(rows.every((r) => r.status === "queued" && r.providerMessageId === null));
    assert.equal((await w.store.listAudit(A))[0].action, "campaign.launch");
  });

  it("records ineligible audience members as skipped with their reason", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    await w.store.createContact(A, contactInput({ phone: "9555500000", name: "No Consent", consentStatus: "unknown", consentSource: "" }));
    await w.store.createContact(A, contactInput({ phone: "9000011111", name: "Stopped", consentStatus: "opted_out", consentSource: "" }));
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const skipped = (await w.store.listRecipients(A, c.id, { status: "skipped" })).map((r) => r.errorCode).sort();
    assert.deepEqual(skipped, ["no_consent", "opted_out"]);
    const stats = await w.store.getCampaignStats(A, c.id);
    assert.equal(stats.selected, 3);
    assert.equal(stats.queued, 1);
    assert.equal(stats.skipped, 2);
  });

  it("a segment sends only to its tags", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"], { tags: ["vip"] });
    await addContacts(w, ["9123456780"], { tags: ["new"] });
    const c = await draft(w, { audience: { type: "tags", tags: ["VIP"] } });
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const rows = await w.store.listRecipients(A, c.id);
    assert.deepEqual(rows.map((r) => r.phone), ["919876543210"]);
  });

  it("launching twice launches once", async () => {
    const w = await world();
    await addContacts(w, phones(2));
    const c = await draft(w);
    const results = await Promise.allSettled([launchCampaign(w.deps, c.id, { mode: "now" }), launchCampaign(w.deps, c.id, { mode: "now" })]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal((await w.store.listRecipients(A, c.id)).length, 2);
    await assert.rejects(() => launchCampaign(w.deps, c.id, { mode: "now" }), (e: unknown) => e instanceof CampaignError && e.status === 409);
  });

  it("refuses when blocked: unapproved template, missing media, no account, nobody eligible", async () => {
    const w = await world();
    const empty = await draft(w);
    await assert.rejects(() => launchCampaign(w.deps, empty.id, { mode: "now" }), /No contacts/);
    await addContacts(w, ["9876543210"]);
    const img = await createDraft(w.deps, { title: "img", templateId: w.imageTemplateId, variables: [{ source: "contact.firstName", value: "" }, { source: "literal", value: "x" }] });
    await assert.rejects(() => launchCampaign(w.deps, img.id, { mode: "now" }), /image/);
    const ok = await createDraft(w.deps, { title: "img ok", templateId: w.imageTemplateId, variables: [{ source: "contact.firstName", value: "" }, { source: "literal", value: "x" }], mediaUrl: "https://cdn.example.com/o.jpg" });
    assert.equal((await launchCampaign(w.deps, ok.id, { mode: "now" })).status, "queued");
  });

  it("cannot launch another workspace's campaign", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    const c = await draft(w);
    const intruder: CampaignDeps = { ...w.deps, workspaceId: B };
    await assert.rejects(() => launchCampaign(intruder, c.id, { mode: "now" }), (e: unknown) => e instanceof CampaignError && e.status === 404);
    await assert.rejects(() => cancelCampaign(intruder, c.id), /not found/i);
    await assert.rejects(() => previewCampaign(intruder, c.id), /not found/i);
    assert.equal((await w.store.getCampaign(A, c.id))?.status, "draft");
  });

  it("scheduling needs a valid time at least a minute ahead", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    const c = await draft(w);
    await assert.rejects(() => launchCampaign(w.deps, c.id, { mode: "schedule", at: "nonsense" }), /valid date/);
    await assert.rejects(() => launchCampaign(w.deps, c.id, { mode: "schedule", at: new Date(w.clock.t + 10_000).toISOString() }), /a minute ahead/);
    const s = await launchCampaign(w.deps, c.id, { mode: "schedule", at: new Date(w.clock.t + 3_600_000).toISOString() });
    assert.equal(s.status, "scheduled");
    assert.equal((await w.store.listRecipients(A, c.id)).length, 0, "recipients are decided when it starts, not when it is scheduled");
  });
});

describe("sending", () => {
  it("sends each recipient once with the right template, values and media, and records provider ids", async () => {
    const w = await world();
    await addContacts(w, ["9876543210", "9123456780"]);
    const c = await createDraft(w.deps, { title: "img", templateId: w.imageTemplateId, variables: [{ source: "contact.firstName", value: "" }, { source: "literal", value: "20% off" }], mediaUrl: "https://cdn.example.com/o.jpg" });
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const { client, sends } = scriptedClient();
    const s = await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(s.submitted, 2);
    assert.equal(sends.length, 2);
    assert.deepEqual(sends.find((x) => x.to === "919123456780"), { to: "919123456780", templateName: "festival_offer", language: "en", bodyValues: ["Customer", "20% off"], headerMedia: { format: "IMAGE", url: "https://cdn.example.com/o.jpg" } });
    const rows = await w.store.listRecipients(A, c.id);
    assert.ok(rows.every((r) => r.status === "submitted" && r.providerMessageId?.startsWith("wamid.") && r.submittedAt));
    assert.ok(rows.every((r) => r.deliveredAt === null), "submitted is not delivered");
    assert.equal((await w.store.getCampaign(A, c.id))?.status, "completed");
  });

  it("two workers running at once send each message exactly once", async () => {
    const w = await world();
    await addContacts(w, phones(10));
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const { client, sends } = scriptedClient();
    await Promise.all([processDueWork({ store: w.store, client, now: w.now }), processDueWork({ store: w.store, client, now: w.now })]);
    assert.equal(sends.length, 10);
    assert.equal(new Set(sends.map((s) => s.to)).size, 10);
    assert.equal((await w.store.getCampaignStats(A, c.id)).submitted, 10);
  });

  it("drains a large campaign in bounded batches", async () => {
    const w = await world();
    await addContacts(w, phones(60));
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const { client, sends } = scriptedClient();
    const first = await processDueWork({ store: w.store, client, now: w.now, batchSize: 25 });
    assert.equal(first.claimed, 25);
    assert.equal(sends.length, 25);
    assert.equal((await w.store.getCampaign(A, c.id))?.status, "sending");
    await processDueWork({ store: w.store, client, now: w.now, batchSize: 25 });
    assert.equal(sends.length, 50);
    const last = await processDueWork({ store: w.store, client, now: w.now, batchSize: 25 });
    assert.equal(last.claimed, 10);
    assert.equal(last.completed, 1);
    assert.equal((await w.store.getCampaign(A, c.id))?.status, "completed");
    assert.equal((await processDueWork({ store: w.store, client, now: w.now })).claimed, 0);
    assert.equal(sends.length, 60);
  });

  it("an opt-out after queuing is honoured at send time", async () => {
    const w = await world();
    await addContacts(w, ["9876543210", "9123456780"]);
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    await w.store.optOutByPhone(A, "919876543210");
    const { client, sends } = scriptedClient();
    const s = await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(s.submitted, 1);
    assert.equal(s.skipped, 1);
    assert.deepEqual(sends.map((x) => x.to), ["919123456780"]);
    const skipped = (await w.store.listRecipients(A, c.id, { status: "skipped" }))[0];
    assert.equal(skipped.errorCode, "opted_out");
  });

  it("a template that stops being approved fails the send instead of sending", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    await w.store.syncTemplates(A, [{ name: "new_arrivals", language: "en", category: "MARKETING", status: "PAUSED", headerFormat: "NONE", headerText: "", body: "Hello {{1}}, new arrivals!", footer: "", bodyVariables: 1 }]);
    const { client, sends } = scriptedClient();
    await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(sends.length, 0);
    const [r] = await w.store.listRecipients(A, c.id);
    assert.equal(r.status, "failed");
    assert.equal(r.errorCode, "template_not_approved");
  });

  it("a campaign that was never launched is never sent", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    await draft(w);
    const { client, sends } = scriptedClient();
    assert.equal((await processDueWork({ store: w.store, client, now: w.now })).claimed, 0);
    assert.equal(sends.length, 0);
  });

  it("the offline mock provider fails an undeliverable number and succeeds for the rest, sending nothing real", async () => {
    const w = await world();
    await addContacts(w, ["9876540000", "9876543210"]);
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    await processDueWork({ store: w.store, client: createMockCloudClient(), now: w.now });
    const rows = await w.store.listRecipients(A, c.id);
    const byPhone = Object.fromEntries(rows.map((r) => [r.phone, r]));
    assert.equal(byPhone["919876540000"].status, "failed");
    assert.equal(byPhone["919876540000"].errorCode, "131026");
    assert.equal(byPhone["919876543210"].status, "submitted");
  });
});

describe("retries and failures", () => {
  it("retries a throttled send after a backoff and then succeeds, without duplicating", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const { client, sends } = scriptedClient((_r, n) => (n === 1 ? metaError(130429, 429, "Rate limit hit") : `wamid.${n}`));
    const first = await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(first.retrying, 1);
    let [r] = await w.store.listRecipients(A, c.id);
    assert.equal(r.status, "queued");
    assert.equal(r.attempts, 1);
    assert.equal(r.errorCode, "130429");
    assert.ok(new Date(r.nextAttemptAt).getTime() > w.clock.t);
    assert.equal((await processDueWork({ store: w.store, client, now: w.now })).claimed, 0, "not before the backoff has passed");
    w.clock.t += 60_000;
    const second = await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(second.submitted, 1);
    [r] = await w.store.listRecipients(A, c.id);
    assert.equal(r.status, "submitted");
    assert.equal(r.attempts, 2);
    assert.equal(r.error, null);
    assert.equal(sends.length, 2);
  });

  it("gives up on a send that is throttled every time, after the maximum attempts", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const { client, sends } = scriptedClient(() => metaError(130429, 429, "Rate limit hit"));
    for (let i = 0; i < 6; i++) {
      await processDueWork({ store: w.store, client, now: w.now });
      w.clock.t += 20 * 60_000;
    }
    assert.equal(sends.length, 3);
    const [r] = await w.store.listRecipients(A, c.id);
    assert.equal(r.status, "failed");
    assert.equal(r.attempts, 3);
    assert.match(r.error ?? "", /gave up after 3 attempts/);
    assert.equal(r.outcomeUnknown, false);
    assert.equal((await w.store.getCampaign(A, c.id))?.status, "completed");
  });

  it("records a permanent failure once, with Meta's code and reason, and never retries it", async () => {
    const w = await world();
    await addContacts(w, ["9876543210", "9123456780"]);
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const { client, sends } = scriptedClient((r) => (r.to === "919876543210" ? metaError(131026, 400, "Message undeliverable") : "wamid.ok"));
    await processDueWork({ store: w.store, client, now: w.now });
    w.clock.t += 3_600_000;
    await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(sends.length, 2);
    const failed = (await w.store.listRecipients(A, c.id, { status: "failed" }))[0];
    assert.equal(failed.errorCode, "131026");
    assert.equal(failed.error, "Message undeliverable");
    assert.ok(failed.failedAt);
    const stats = await w.store.getCampaignStats(A, c.id);
    assert.equal(stats.failed, 1);
    assert.equal(stats.submitted, 1);
  });

  it("never retries an unknown outcome: a timeout may have sent the message", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const { client, sends } = scriptedClient(() => new CloudError({ message: "Could not reach WhatsApp: timeout", hadErrorBody: false, network: true }));
    await processDueWork({ store: w.store, client, now: w.now });
    w.clock.t += 3_600_000;
    await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(sends.length, 1);
    const [r] = await w.store.listRecipients(A, c.id);
    assert.equal(r.status, "failed");
    assert.equal(r.outcomeUnknown, true);
    assert.match(r.error ?? "", /may or may not have been delivered/);
  });

  it("an unexpected error is recorded as an unknown outcome, not retried", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const { client, sends } = scriptedClient(() => new TypeError("boom"));
    await processDueWork({ store: w.store, client, now: w.now });
    w.clock.t += 3_600_000;
    await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(sends.length, 1);
    assert.equal((await w.store.listRecipients(A, c.id))[0].outcomeUnknown, true);
  });

  it("a worker that died mid-send leaves a row that is failed as unknown, never sent again", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    await w.store.claimDueRecipients(10, w.now()); // claimed, then the worker "crashed"
    const { client, sends } = scriptedClient();
    w.clock.t += STALE_SENDING_MS + 1000;
    const s = await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(s.recovered, 1);
    assert.equal(sends.length, 0);
    const [r] = await w.store.listRecipients(A, c.id);
    assert.equal(r.status, "failed");
    assert.equal(r.outcomeUnknown, true);
  });
});

describe("account problems, cancel and schedule", () => {
  it("an expired token pauses the campaign, keeps the rest queued, marks the account invalid, and resumes after reconnecting", async () => {
    const w = await world();
    await addContacts(w, phones(4));
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const { client, sends } = scriptedClient(() => metaError(190, 401, "Session has expired"));
    const s = await processDueWork({ store: w.store, client, now: w.now, batchSize: 4 });
    assert.ok(s.paused >= 1);
    assert.equal((await w.store.getCampaign(A, c.id))?.status, "paused");
    assert.equal((await w.store.getAccount(A))?.status, "invalid");
    const rows = await w.store.listRecipients(A, c.id);
    assert.ok(rows.every((r) => r.status === "queued"), "nothing was lost or failed");
    assert.ok(rows.every((r) => r.attempts === 0), "the attempts did not count");
    assert.ok(sends.length <= 4);
    assert.equal((await processDueWork({ store: w.store, client, now: w.now })).claimed, 0, "paused campaigns are not processed");
    await assert.rejects(() => resumeCampaign(w.deps, c.id), /Reconnect/);

    await w.store.saveAccount(A, { provider: "meta", wabaId: "2055550002", phoneNumberId: "1055550001", displayPhone: "", verifiedName: "", qualityRating: null, secretEnc: sealToken(A, "EAAB-new-token-1234567890") });
    await resumeCampaign(w.deps, c.id);
    const ok = scriptedClient();
    await processDueWork({ store: w.store, client: ok.client, now: w.now });
    assert.equal(ok.sends.length, 4);
    assert.equal((await w.store.getCampaign(A, c.id))?.status, "completed");
  });

  it("a disconnected account pauses instead of failing every recipient", async () => {
    const w = await world();
    await addContacts(w, phones(2));
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    await w.store.deleteAccount(A);
    const { client, sends } = scriptedClient();
    await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(sends.length, 0);
    assert.equal((await w.store.getCampaign(A, c.id))?.status, "paused");
    assert.equal((await w.store.getCampaignStats(A, c.id)).failed, 0);
  });

  it("cancel skips everything still waiting and stops further sends", async () => {
    const w = await world();
    await addContacts(w, phones(6));
    const c = await draft(w);
    await launchCampaign(w.deps, c.id, { mode: "now" });
    const { client, sends } = scriptedClient();
    await processDueWork({ store: w.store, client, now: w.now, batchSize: 2 });
    const r = await cancelCampaign(w.deps, c.id);
    assert.equal(r.campaign.status, "cancelled");
    assert.equal(r.skipped, 4);
    await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(sends.length, 2);
    const stats = await w.store.getCampaignStats(A, c.id);
    assert.equal(stats.submitted, 2);
    assert.equal(stats.skipped, 4);
    await assert.rejects(() => cancelCampaign(w.deps, c.id), /can no longer be cancelled/);
    assert.ok((await w.store.listAudit(A)).some((a) => a.action === "campaign.cancel"));
  });

  it("a scheduled campaign waits for its time, then starts and sends", async () => {
    const w = await world();
    await addContacts(w, phones(3));
    const c = await draft(w);
    const at = new Date(w.clock.t + 3_600_000);
    await launchCampaign(w.deps, c.id, { mode: "schedule", at: at.toISOString() });
    const { client, sends } = scriptedClient();
    const early = await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(early.promoted, 0);
    assert.equal(sends.length, 0);
    w.clock.t = at.getTime() + 1000;
    const due = await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(due.promoted, 1);
    assert.equal(due.submitted, 3);
    assert.equal((await w.store.getCampaign(A, c.id))?.status, "completed");
    assert.ok((await w.store.listAudit(A)).some((a) => a.action === "campaign.start"));
  });

  it("a scheduled campaign whose account was disconnected pauses when it comes due", async () => {
    const w = await world();
    await addContacts(w, ["9876543210"]);
    const c = await draft(w);
    const at = new Date(w.clock.t + 3_600_000);
    await launchCampaign(w.deps, c.id, { mode: "schedule", at: at.toISOString() });
    await w.store.deleteAccount(A);
    w.clock.t = at.getTime() + 1000;
    const { client, sends } = scriptedClient();
    const s = await processDueWork({ store: w.store, client, now: w.now });
    assert.equal(s.paused, 1);
    assert.equal(sends.length, 0);
    assert.equal((await w.store.getCampaign(A, c.id))?.status, "paused");
  });

  it("a workspace-scoped run touches only that workspace", async () => {
    const a = await world(A);
    await addContacts(a, ["9876543210"]);
    const ca = await draft(a);
    await launchCampaign(a.deps, ca.id, { mode: "now" });
    // A second tenant in the same store.
    const b: World = { ...a, deps: { ...a.deps, workspaceId: B } };
    await b.store.saveAccount(B, { provider: "meta", wabaId: "3055550003", phoneNumberId: "1055550009", displayPhone: "", verifiedName: "", qualityRating: null, secretEnc: sealToken(B, "EAAB-b-token-1234567890") });
    const tpl = (await b.store.syncTemplates(B, [{ name: "new_arrivals", language: "en", category: "MARKETING", status: "APPROVED", headerFormat: "NONE", headerText: "", body: "Hello {{1}}", footer: "", bodyVariables: 1 }]))[0];
    await b.store.createContact(B, contactInput({ phone: "9123456780" }));
    const cb = await createDraft(b.deps, { title: "B", templateId: tpl.id, variables: firstName });
    await launchCampaign(b.deps, cb.id, { mode: "now" });

    const { client, sends } = scriptedClient();
    await processDueWork({ store: a.store, client, now: a.now, workspaceId: A });
    assert.deepEqual(sends.map((s) => s.to), ["919876543210"]);
    assert.equal((await a.store.getCampaign(B, cb.id))?.status, "queued", "workspace B's campaign was not processed by A's run");
    await processDueWork({ store: a.store, client, now: a.now });
    assert.deepEqual(sends.map((s) => s.to).sort(), ["919123456780", "919876543210"]);
  });
});
