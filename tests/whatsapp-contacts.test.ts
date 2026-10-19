/**
 * WhatsApp marketing: the contact service behind the API. Adding and editing contacts, deliberate and audited
 * consent changes, opt-out, tenant scoping, and CSV import (dry run, real run, consent never inferred).
 */
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { CampaignError } from "../src/lib/whatsapp/campaigns";
import { addContact, editContact, importContacts, removeContact } from "../src/lib/whatsapp/contacts";
import { MemoryWaStore } from "../src/lib/whatsapp/memory-store";
import { contactEligibility } from "../src/lib/whatsapp/consent";

const NOW = new Date("2026-10-19T10:00:00Z");
let store: MemoryWaStore;
const who = (ws = "ws-a") => ({ store, workspaceId: ws, actorId: "u1" });
beforeEach(() => {
  store = new MemoryWaStore();
});

describe("add and edit", () => {
  it("adds a contact with unknown consent by default: it is not eligible", async () => {
    const c = await addContact(who(), { name: "Priya", phone: "98765 43210" }, NOW);
    assert.equal(c.consentStatus, "unknown");
    assert.equal(contactEligibility(c).eligible, false);
    assert.equal((await store.listAudit("ws-a"))[0].action, "contact.create");
  });

  it("recording an opt-in needs a source and stamps the time", async () => {
    await assert.rejects(() => addContact(who(), { name: "A", phone: "9876543210", consentStatus: "opted_in" }, NOW), /where the consent came from/);
    const c = await addContact(who(), { name: "A", phone: "9876543210", consentStatus: "opted_in", consentSource: "in-store form" }, NOW);
    assert.equal(c.consentAt, NOW.toISOString());
    assert.equal(c.consentSource, "in-store form");
    assert.equal(contactEligibility(c).eligible, true);
  });

  it("rejects an invalid number and a duplicate", async () => {
    await assert.rejects(() => addContact(who(), { name: "A", phone: "123" }, NOW), /valid WhatsApp number/);
    await addContact(who(), { name: "A", phone: "9876543210" }, NOW);
    await assert.rejects(() => addContact(who(), { name: "B", phone: "+91 98765 43210" }, NOW), /already exists/);
  });

  it("editing details leaves consent alone, even when the contact has no recorded source", async () => {
    const c = await addContact(who(), { name: "A", phone: "9876543210", consentStatus: "opted_in", consentSource: "form" }, NOW);
    const e = await editContact(who(), c.id, { name: "Renamed", tags: ["VIP"], metadata: { city: "Pune" } }, NOW);
    assert.equal(e.name, "Renamed");
    assert.deepEqual(e.tags, ["vip"]);
    assert.equal(e.consentStatus, "opted_in");
    assert.equal(e.consentAt, c.consentAt);
    assert.equal((await store.listAudit("ws-a")).some((a) => a.action.startsWith("contact.consent")), false);
  });

  it("opting out is audited and absolute; opting back in is deliberate, audited and needs a source", async () => {
    const c = await addContact(who(), { name: "A", phone: "9876543210", consentStatus: "opted_in", consentSource: "form" }, NOW);
    const out = await editContact(who(), c.id, { consentStatus: "opted_out" }, NOW);
    assert.ok(out.optedOutAt);
    assert.equal(contactEligibility(out).eligible, false);
    await assert.rejects(() => editContact(who(), c.id, { consentStatus: "opted_in" }, NOW), /where the consent came from/);
    const back = await editContact(who(), c.id, { consentStatus: "opted_in", consentSource: "re-subscribed at counter" }, NOW);
    assert.equal(back.optedOutAt, null);
    assert.equal(contactEligibility(back).eligible, true);
    assert.deepEqual((await store.listAudit("ws-a")).map((a) => a.action).filter((a) => a.startsWith("contact.consent")), ["contact.consent.opted_in", "contact.consent.opted_out"]);
  });

  it("another workspace cannot edit or remove a contact", async () => {
    const c = await addContact(who(), { name: "A", phone: "9876543210" }, NOW);
    await assert.rejects(() => editContact(who("ws-b"), c.id, { name: "Hacked" }, NOW), (e: unknown) => e instanceof CampaignError && e.status === 404);
    await assert.rejects(() => removeContact(who("ws-b"), c.id), (e: unknown) => e instanceof CampaignError && e.status === 404);
    assert.equal((await store.getContact("ws-a", c.id))?.name, "A");
    await removeContact(who(), c.id);
    assert.equal(await store.getContact("ws-a", c.id), null);
    assert.equal((await store.listAudit("ws-a"))[0].action, "contact.delete");
  });

  it("changing a phone to one that belongs to another contact is refused", async () => {
    await addContact(who(), { name: "A", phone: "9876543210" }, NOW);
    const b = await addContact(who(), { name: "B", phone: "9123456780" }, NOW);
    await assert.rejects(() => editContact(who(), b.id, { phone: "9876543210" }, NOW), /already exists/);
  });
});

describe("import", () => {
  const csv = ["name,phone,consent,consent source,tags,city", "Priya,98765 43210,yes,signup form,vip,Pune", "Rahul,91234 56780,,,,Mumbai", "Bad,123,yes,,,", "Priya Dup,+91 98765 43210,yes,,,"].join("\n");

  it("a dry run reports counts and errors and saves nothing", async () => {
    const r = await importContacts(who(), csv, true, NOW);
    assert.deepEqual({ ready: r.ready, optedIn: r.optedIn, dup: r.duplicatesInFile, errors: r.errors.length, created: r.created }, { ready: 2, optedIn: 1, dup: 1, errors: 2, created: 0 });
    assert.equal((await store.listContacts("ws-a")).length, 0);
    assert.equal((await store.listAudit("ws-a")).length, 0);
  });

  it("a real run saves the good rows, reports the bad ones by line, and audits counts without phone numbers", async () => {
    const r = await importContacts(who(), csv, false, NOW);
    assert.equal(r.created, 2);
    assert.deepEqual(r.errors.map((e) => e.line), [4, 5]);
    const contacts = await store.listContacts("ws-a");
    assert.equal(contacts.find((c) => c.name === "Priya")?.consentStatus, "opted_in");
    assert.equal(contacts.find((c) => c.name === "Rahul")?.consentStatus, "unknown", "consent is never inferred");
    const audit = (await store.listAudit("ws-a"))[0];
    assert.equal(audit.action, "contacts.import");
    assert.equal(JSON.stringify(audit).includes("9876543210"), false);
  });

  it("re-importing never clears an opt-out", async () => {
    await importContacts(who(), csv, false, NOW);
    const priya = (await store.listContacts("ws-a")).find((c) => c.name === "Priya")!;
    await editContact(who(), priya.id, { consentStatus: "opted_out" }, NOW);
    const again = await importContacts(who(), csv, false, NOW);
    assert.equal(again.keptOptedOut, 1);
    assert.equal((await store.getContact("ws-a", priya.id))?.consentStatus, "opted_out");
  });

  it("a file with no usable rows is rejected with the reason", async () => {
    await assert.rejects(() => importContacts(who(), "name,city\nA,B", false, NOW), /No phone column/);
  });

  it("imports into one workspace only", async () => {
    await importContacts(who("ws-a"), csv, false, NOW);
    assert.equal((await store.listContacts("ws-b")).length, 0);
  });
});
