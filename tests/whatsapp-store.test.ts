/**
 * WhatsApp marketing store contract, run against the in-memory store: tenant isolation (workspace B can
 * never read, change or delete workspace A's data), duplicates, consent-safe imports, the exclusive claim on
 * queued recipients, compare-and-set updates, and stats derived from recipient rows only.
 */
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { MemoryWaStore } from "../src/lib/whatsapp/memory-store";
import { DuplicateContactError, PhoneNumberInUseError, type RecipientCreate } from "../src/lib/whatsapp/store";
import type { WaContactInput } from "../src/lib/whatsapp/types";
import { validateContactInput } from "../src/lib/whatsapp/validate";

const A = "ws-a";
const B = "ws-b";

function input(over: Partial<WaContactInput> = {}): Required<WaContactInput> {
  const r = validateContactInput({ name: "Priya", phone: "9876543210", consentStatus: "opted_in", consentSource: "signup form", ...over });
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

let store: MemoryWaStore;
beforeEach(() => {
  store = new MemoryWaStore();
});

async function seedCampaign(ws: string, phones: string[]) {
  const tpl = (await store.syncTemplates(ws, [{ name: "offer", language: "en", category: "MARKETING", status: "APPROVED", headerFormat: "NONE", headerText: "", body: "Hi {{1}}", footer: "", bodyVariables: 1 }]))[0];
  const contacts = [];
  for (const phone of phones) contacts.push(await store.createContact(ws, input({ phone })));
  const campaign = await store.createCampaign(ws, { title: "Diwali", templateId: tpl.id, variables: [{ source: "contact.firstName", value: "" }], mediaUrl: null, audience: { type: "all" }, scheduledFor: null, createdById: "u1" });
  const rows: RecipientCreate[] = contacts.map((c) => ({ contactId: c.id, phone: c.phone, status: "queued" }));
  await store.enqueueRecipients(ws, campaign.id, rows);
  await store.updateCampaign(ws, campaign.id, { status: "queued" });
  return { tpl, contacts, campaign };
}

describe("tenant isolation", () => {
  it("contacts of one workspace are invisible and untouchable from another", async () => {
    const c = await store.createContact(A, input());
    assert.equal((await store.listContacts(B)).length, 0);
    assert.equal(await store.getContact(B, c.id), null);
    assert.equal(await store.updateContact(B, c.id, { name: "Hacked" }), null);
    await store.deleteContact(B, c.id);
    assert.equal((await store.getContact(A, c.id))?.name, "Priya");
    assert.equal(await store.optOutByPhone(B, c.phone), 0);
    assert.equal((await store.getContact(A, c.id))?.consentStatus, "opted_in");
  });

  it("the same phone number can exist in two workspaces", async () => {
    await store.createContact(A, input());
    await store.createContact(B, input());
    assert.equal((await store.listContacts(A)).length, 1);
    assert.equal((await store.listContacts(B)).length, 1);
  });

  it("an opt-out in one workspace does not opt the person out in another", async () => {
    const a = await store.createContact(A, input());
    const b = await store.createContact(B, input());
    assert.equal(await store.optOutByPhone(A, a.phone), 1);
    assert.equal((await store.getContact(A, a.id))?.consentStatus, "opted_out");
    assert.equal((await store.getContact(B, b.id))?.consentStatus, "opted_in");
  });

  it("campaigns, templates, recipients and audit are scoped", async () => {
    const { campaign, tpl } = await seedCampaign(A, ["9876543210"]);
    assert.equal((await store.listCampaigns(B)).length, 0);
    assert.equal(await store.getCampaign(B, campaign.id), null);
    assert.equal(await store.updateCampaign(B, campaign.id, { title: "x" }), null);
    assert.equal(await store.transitionCampaign(B, campaign.id, ["queued"], { status: "cancelled" }), null);
    await store.deleteCampaign(B, campaign.id);
    assert.ok(await store.getCampaign(A, campaign.id));
    assert.equal(await store.getTemplate(B, tpl.id), null);
    assert.equal((await store.listTemplates(B)).length, 0);
    assert.equal((await store.listRecipients(B, campaign.id)).length, 0);
    assert.equal((await store.getCampaignStats(B, campaign.id)).selected, 0);
    await store.appendAudit(A, { actorId: "u1", action: "campaign.create", entityType: "campaign" });
    assert.equal((await store.listAudit(B)).length, 0);
    assert.equal((await store.listAudit(A)).length, 1);
  });

  it("cannot enqueue another workspace's contacts into a campaign", async () => {
    const { campaign } = await seedCampaign(A, ["9876543210"]);
    const foreign = await store.createContact(B, input({ phone: "9123456780" }));
    assert.equal(await store.enqueueRecipients(A, campaign.id, [{ contactId: foreign.id, phone: foreign.phone, status: "queued" }]), 0);
    assert.equal(await store.enqueueRecipients(B, campaign.id, [{ contactId: foreign.id, phone: foreign.phone, status: "queued" }]), 0);
  });

  it("recipient updates and lookups are scoped to the owning workspace", async () => {
    const { campaign } = await seedCampaign(A, ["9876543210"]);
    const [r] = await store.listRecipients(A, campaign.id);
    assert.equal(await store.updateRecipient(B, r.id, { status: "sent" }), null);
    await store.updateRecipient(A, r.id, { providerMessageId: "wamid.1" });
    assert.equal(await store.findRecipientByMessageId(B, "wamid.1"), null);
    assert.equal((await store.findRecipientByMessageId(A, "wamid.1"))?.id, r.id);
  });

  it("the account is per workspace, never exposes the secret, and a number belongs to one workspace", async () => {
    const save = { provider: "meta" as const, wabaId: "w1", phoneNumberId: "p1", displayPhone: "+91 98765 43210", verifiedName: "Shop", qualityRating: "GREEN", secretEnc: "v1.sealed" };
    const acc = await store.saveAccount(A, save);
    assert.equal(JSON.stringify(acc).includes("sealed"), false);
    assert.equal(await store.getAccount(B), null);
    assert.equal(await store.getAccountSecret(B), null);
    assert.equal(await store.getAccountSecret(A), "v1.sealed");
    assert.equal((await store.findAccountByPhoneNumberId("p1"))?.workspaceId, A);
    await assert.rejects(() => store.saveAccount(B, save), PhoneNumberInUseError);
    await store.deleteAccount(B);
    assert.ok(await store.getAccount(A));
    await store.updateAccount(A, { status: "disconnected" });
    assert.equal(await store.findAccountByPhoneNumberId("p1"), null);
  });
});

describe("contacts", () => {
  it("rejects a duplicate phone in a workspace, on create and on edit", async () => {
    const a = await store.createContact(A, input());
    await assert.rejects(() => store.createContact(A, input({ name: "Other" })), DuplicateContactError);
    const b = await store.createContact(A, input({ phone: "9123456780" }));
    await assert.rejects(() => store.updateContact(A, b.id, { phone: a.phone }), DuplicateContactError);
  });

  it("stamps consent on opt-in and opt-out, and a deliberate opt-in clears the opt-out", async () => {
    const c = await store.createContact(A, input({ consentStatus: "unknown", consentSource: "" }));
    assert.equal(c.consentAt, null);
    const inn = await store.updateContact(A, c.id, { consentStatus: "opted_in", consentSource: "in-store" });
    assert.ok(inn?.consentAt);
    assert.equal(inn?.consentSource, "in-store");
    const out = await store.updateContact(A, c.id, { consentStatus: "opted_out" });
    assert.ok(out?.optedOutAt);
    assert.equal(out?.consentAt, null);
    const back = await store.updateContact(A, c.id, { consentStatus: "opted_in", consentSource: "re-subscribed via form" });
    assert.equal(back?.optedOutAt, null);
  });

  it("import creates, updates by phone, and never clears an opt-out or downgrades consent", async () => {
    const stopped = await store.createContact(A, input({ phone: "9000011111" }));
    await store.optOutByPhone(A, stopped.phone);
    const member = await store.createContact(A, input({ phone: "9123456780", tags: ["vip"] }));
    const outcome = await store.upsertContacts(A, [
      input({ phone: "9000011111", name: "Stopped", consentStatus: "opted_in", consentSource: "csv import" }),
      input({ phone: "9123456780", name: "Member Renamed", consentStatus: "unknown", consentSource: "", tags: ["pune"], metadata: { city: "Pune" } }),
      input({ phone: "9555500000", name: "Brand New" }),
    ]);
    assert.deepEqual(outcome, { created: 1, updated: 2, keptOptedOut: 1 });
    const s = await store.getContact(A, stopped.id);
    assert.equal(s?.consentStatus, "opted_out");
    assert.ok(s?.optedOutAt);
    const m = await store.getContact(A, member.id);
    assert.equal(m?.name, "Member Renamed");
    assert.equal(m?.consentStatus, "opted_in");
    assert.deepEqual(m?.tags, ["vip", "pune"]);
    assert.deepEqual(m?.metadata, { city: "Pune" });
    assert.equal((await store.listContacts(A)).length, 3);
  });

  it("deleting a contact removes their recipient rows", async () => {
    const { campaign, contacts } = await seedCampaign(A, ["9876543210"]);
    await store.deleteContact(A, contacts[0].id);
    assert.equal((await store.listRecipients(A, campaign.id)).length, 0);
  });
});

describe("templates", () => {
  it("syncs by name and language and marks templates Meta no longer lists as DELETED", async () => {
    const base = { category: "MARKETING", status: "APPROVED", headerFormat: "NONE" as const, headerText: "", footer: "", bodyVariables: 0 };
    await store.syncTemplates(A, [{ ...base, name: "a", language: "en", body: "A" }, { ...base, name: "b", language: "en", body: "B" }]);
    const second = await store.syncTemplates(A, [{ ...base, name: "a", language: "en", body: "A v2", status: "PAUSED" }]);
    assert.deepEqual(second.map((t) => [t.name, t.status, t.body]), [["a", "PAUSED", "A v2"], ["b", "DELETED", "B"]]);
  });
});

describe("recipient queue", () => {
  it("enqueue is idempotent per campaign and contact", async () => {
    const { campaign, contacts } = await seedCampaign(A, ["9876543210"]);
    assert.equal(await store.enqueueRecipients(A, campaign.id, [{ contactId: contacts[0].id, phone: contacts[0].phone, status: "queued" }]), 0);
    assert.equal((await store.listRecipients(A, campaign.id)).length, 1);
  });

  it("a recipient can be claimed by only one worker", async () => {
    await seedCampaign(A, ["9876543210", "9123456780", "9555500000"]);
    const now = new Date(Date.now() + 1000);
    const [first, second] = await Promise.all([store.claimDueRecipients(10, now), store.claimDueRecipients(10, now)]);
    assert.equal(first.length + second.length, 3);
    const ids = [...first, ...second].map((r) => r.id);
    assert.equal(new Set(ids).size, 3);
    assert.ok([...first, ...second].every((r) => r.status === "sending" && r.attempts === 1));
  });

  it("claims respect the limit, the due time, the campaign status and the workspace", async () => {
    const { campaign } = await seedCampaign(A, ["9876543210", "9123456780", "9555500000"]);
    await seedCampaign(B, ["9876543210"]);
    const now = new Date(Date.now() + 1000);
    assert.equal((await store.claimDueRecipients(2, now, A)).length, 2);
    assert.equal((await store.claimDueRecipients(10, now, A)).length, 1);
    assert.equal((await store.claimDueRecipients(10, new Date(0))).length, 0, "not yet due");
    assert.equal((await store.claimDueRecipients(10, now)).length, 1, "workspace B's row is claimable without a workspace filter");
    const { campaign: draft } = await seedCampaign("ws-c", ["9876543210"]);
    await store.updateCampaign("ws-c", draft.id, { status: "draft" });
    assert.equal((await store.claimDueRecipients(10, now, "ws-c")).length, 0, "draft campaigns are never sent");
    assert.equal(campaign.status, "draft");
  });

  it("updateRecipient with ifStatus is a compare-and-set", async () => {
    const { campaign } = await seedCampaign(A, ["9876543210"]);
    const [claimed] = await store.claimDueRecipients(1, new Date(Date.now() + 1000));
    assert.equal(await store.updateRecipient(A, claimed.id, { status: "sent" }, "queued"), null);
    assert.equal((await store.updateRecipient(A, claimed.id, { status: "submitted" }, "sending"))?.status, "submitted");
    assert.equal((await store.listRecipients(A, campaign.id))[0].status, "submitted");
  });

  it("recovers rows stuck in sending as failed with an unknown outcome, never back to queued", async () => {
    const { campaign } = await seedCampaign(A, ["9876543210"]);
    await store.claimDueRecipients(1, new Date(Date.now() + 1000));
    assert.equal(await store.recoverStaleSending(new Date(Date.now() - 60_000)), 0, "not stale yet");
    assert.equal(await store.recoverStaleSending(new Date(Date.now() + 60_000)), 1);
    const [r] = await store.listRecipients(A, campaign.id);
    assert.equal(r.status, "failed");
    assert.equal(r.outcomeUnknown, true);
  });

  it("transitionCampaign only applies from an allowed status", async () => {
    const { campaign } = await seedCampaign(A, ["9876543210"]);
    assert.equal(await store.transitionCampaign(A, campaign.id, ["draft"], { status: "queued" }), null);
    assert.equal((await store.transitionCampaign(A, campaign.id, ["queued"], { status: "cancelled" }))?.status, "cancelled");
    assert.equal(await store.transitionCampaign(A, campaign.id, ["queued"], { status: "cancelled" }), null);
  });

  it("skipQueuedRecipients cancels waiting rows only", async () => {
    const { campaign } = await seedCampaign(A, ["9876543210", "9123456780"]);
    await store.claimDueRecipients(1, new Date(Date.now() + 1000));
    assert.equal(await store.skipQueuedRecipients(A, campaign.id, "Campaign cancelled"), 1);
    assert.equal(await store.countPendingRecipients(A, campaign.id), 1, "the one in flight stays");
  });

  it("stats come only from recipient rows", async () => {
    const { campaign } = await seedCampaign(A, ["9876543210", "9123456780", "9555500000", "9000011111", "9000022222"]);
    const rows = await store.listRecipients(A, campaign.id);
    const set = (i: number, status: "sent" | "delivered" | "read" | "failed" | "queued", extra = {}) => store.updateRecipient(A, rows[i].id, { status, ...extra });
    await set(0, "read", { providerMessageId: "w0", billable: true });
    await set(1, "delivered", { providerMessageId: "w1", billable: true });
    await set(2, "sent", { providerMessageId: "w2" });
    await set(3, "failed", { providerMessageId: "w3" }); // accepted by Meta, then reported failed
    await set(4, "failed"); // rejected at send time
    const s = await store.getCampaignStats(A, campaign.id);
    assert.deepEqual(s, { selected: 5, queued: 0, submitted: 4, sent: 3, delivered: 2, read: 1, failed: 2, skipped: 0, billable: 2 });
  });
});
