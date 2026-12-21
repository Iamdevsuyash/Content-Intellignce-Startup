/**
 * Retention (phase 0, assisted WhatsApp): phone and date handling, the CSV importer, message
 * templates in English and Hindi, the daily list rules (cooldowns, opt-outs, one nudge per
 * person), and the store's workspace isolation.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addDays, daysBetween, localDate, parseAppointment, parseFlexibleDate, zonedToUtc } from "../src/lib/retention/dates";
import { parseContactsCsv, parseCsvRows } from "../src/lib/retention/csv";
import { seedDemoContacts } from "../src/lib/retention/demo";
import { MemoryRetentionStore } from "../src/lib/retention/memory-store";
import { buildMessage } from "../src/lib/retention/messages";
import { formatPhone, normalizePhone, whatsappUrl } from "../src/lib/retention/phone";
import { buildDueList, COOLDOWN_HOURS } from "../src/lib/retention/queue";
import { templateVariables } from "../src/lib/retention/send";
import { checkCompliance } from "../src/lib/compliance";
import { DuplicateContactError } from "../src/lib/retention/store";
import type { RetentionContact, RetentionOutreach } from "../src/lib/retention/types";
import { validateContactInput, validatePatch } from "../src/lib/retention/validate";

const TZ = "Asia/Kolkata";
// 11:00 IST on Wed 14 Oct 2026.
const NOW = new Date("2026-10-14T05:30:00Z");
const TODAY = "2026-10-14";

function contact(overrides: Partial<RetentionContact> = {}): RetentionContact {
  return {
    id: "c1",
    workspaceId: "w1",
    name: "Priya Sharma",
    phone: "919876543210",
    language: "en",
    treatment: "",
    lastVisitOn: null,
    recallAfterDays: null,
    followUpOn: null,
    appointmentAt: null,
    consent: "confirmed",
    optedOutAt: null,
    notes: "",
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...overrides,
  };
}

function outreach(contactId: string, kind: RetentionOutreach["kind"], hoursAgo: number): RetentionOutreach {
  const at = new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString();
  return { id: `o-${contactId}-${kind}`, workspaceId: "w1", contactId, kind, channel: "whatsapp-link", status: "opened", provider: null, providerMessageId: null, error: null, language: "en", message: "", createdAt: at, updatedAt: at };
}

const list = (contacts: RetentionContact[], history: RetentionOutreach[] = []) => buildDueList(contacts, history, { now: NOW, timeZone: TZ, clinic: "SmileCare" });

describe("phone numbers", () => {
  it("normalises the formats people type", () => {
    for (const input of ["9876543210", "98765 43210", "+91 98765 43210", "09876543210", "91-98765-43210", "0091 98765 43210"]) {
      assert.equal(normalizePhone(input), "919876543210", input);
    }
  });

  it("rejects numbers that cannot receive WhatsApp", () => {
    for (const input of ["", "12345", "5876543210", "abcdefghij", "+1", "0123456789012345678"]) assert.equal(normalizePhone(input), null, input);
  });

  it("keeps other countries' numbers that already carry a code", () => {
    assert.equal(normalizePhone("+44 7911 123456"), "447911123456");
  });

  it("builds a click-to-chat link with the message encoded", () => {
    const url = whatsappUrl("919876543210", "Hi & bye?");
    assert.equal(url, "https://wa.me/919876543210?text=Hi%20%26%20bye%3F");
    assert.equal(formatPhone("919876543210"), "+91 98765 43210");
  });
});

describe("dates", () => {
  it("reads the local date in the workspace timezone", () => {
    assert.equal(localDate(new Date("2026-10-13T20:00:00Z"), TZ), "2026-10-14");
    assert.equal(localDate(new Date("2026-10-13T20:00:00Z"), "UTC"), "2026-10-13");
  });

  it("does calendar arithmetic across month ends", () => {
    assert.equal(addDays("2026-10-30", 3), "2026-11-02");
    assert.equal(daysBetween("2026-10-01", "2026-10-14"), 13);
  });

  it("parses day-first spreadsheet dates and rejects impossible ones", () => {
    assert.equal(parseFlexibleDate("14/10/2026"), "2026-10-14");
    assert.equal(parseFlexibleDate("4-1-26"), "2026-01-04");
    assert.equal(parseFlexibleDate("2026-10-14"), "2026-10-14");
    assert.equal(parseFlexibleDate("31/02/2026"), null);
    assert.equal(parseFlexibleDate("tomorrow"), null);
  });

  it("converts wall-clock times in a zone to the right instant", () => {
    assert.equal(zonedToUtc("2026-10-14", 16, 30, "Asia/Kolkata").toISOString(), "2026-10-14T11:00:00.000Z");
    assert.equal(zonedToUtc("2026-01-15", 9, 0, "America/New_York").toISOString(), "2026-01-15T14:00:00.000Z");
    assert.equal(zonedToUtc("2026-07-15", 9, 0, "America/New_York").toISOString(), "2026-07-15T13:00:00.000Z");
  });

  it("parses appointment cells with and without a time", () => {
    assert.equal(parseAppointment("15/10/2026 4:30 PM", TZ)?.toISOString(), "2026-10-15T11:00:00.000Z");
    assert.equal(parseAppointment("2026-10-15 16:30", TZ)?.toISOString(), "2026-10-15T11:00:00.000Z");
    assert.equal(parseAppointment("2026-10-15", TZ)?.toISOString(), "2026-10-15T04:30:00.000Z");
    assert.equal(parseAppointment("15/10/2026 25:00", TZ), null);
  });
});

describe("validation", () => {
  it("normalises a good contact and defaults the rest", () => {
    const r = validateContactInput({ name: "  Priya  ", phone: "98765 43210", recallAfterDays: "90" });
    assert.ok(r.ok);
    assert.equal(r.value.name, "Priya");
    assert.equal(r.value.phone, "919876543210");
    assert.equal(r.value.recallAfterDays, 90);
    assert.equal(r.value.language, undefined);
    assert.equal(r.value.consent, "unknown");
  });

  it("explains what is wrong", () => {
    assert.match(String((validateContactInput({ name: "", phone: "9876543210" }) as { error: string }).error), /Name/);
    assert.match(String((validateContactInput({ name: "A", phone: "123" }) as { error: string }).error), /valid WhatsApp number/);
    assert.match(String((validateContactInput({ name: "A", phone: "9876543210", followUpOn: "14/10/2026" }) as { error: string }).error), /followUpOn/);
    assert.match(String((validateContactInput({ name: "A", phone: "9876543210", recallAfterDays: 0 }) as { error: string }).error), /Recall/);
    assert.match(String((validateContactInput({ name: "A", phone: "9876543210", language: "fr" }) as { error: string }).error), /Language/);
  });

  it("a patch returns only the fields sent, and null clears a date", () => {
    const current = { name: "Priya", phone: "919876543210", followUpOn: "2026-10-10" } as RetentionContact;
    const r = validatePatch(current, { followUpOn: null, treatment: "Acne" });
    assert.ok(r.ok);
    assert.deepEqual(r.value, { followUpOn: null, treatment: "Acne" });
  });
});

describe("CSV import", () => {
  it("parses quotes, commas inside cells, CRLF and a BOM", () => {
    const rows = parseCsvRows('﻿name,notes\r\n"Sharma, Priya","said ""hi"""\r\n\r\nRahul,x\r\n');
    assert.deepEqual(rows, [["name", "notes"], ["Sharma, Priya", 'said "hi"'], ["Rahul", "x"]]);
  });

  it("imports flexible headers and formats", () => {
    const csv = [
      "Patient Name,Mobile No,Language,Service,Last Visit,Next Visit,Appointment,Recall Days,Opt-in",
      "Priya Sharma,98765 43210,Hindi,Laser,02/09/2026,14/10/2026,,90,yes",
      "Rahul Verma,+91 91234 56780,,Acne,,,15/10/2026 4:30 PM,,",
    ].join("\n");
    const { rows, errors } = parseContactsCsv(csv, TZ);
    assert.deepEqual(errors, []);
    assert.equal(rows.length, 2);
    assert.deepEqual(
      { ...rows[0].value },
      { name: "Priya Sharma", phone: "919876543210", language: "hi", treatment: "Laser", lastVisitOn: "2026-09-02", followUpOn: "2026-10-14", appointmentAt: null, recallAfterDays: 90, consent: "confirmed", notes: "" },
    );
    assert.equal(rows[1].value.appointmentAt, "2026-10-15T11:00:00.000Z");
    assert.equal(rows[1].value.language, undefined);
  });

  it("reports bad rows by line and still imports the good ones", () => {
    const csv = ["name,phone,last visit", "Good,9876543210,", "Bad Phone,12,", "Bad Date,9876543211,32/13/2026", ",9876543212,"].join("\n");
    const { rows, errors } = parseContactsCsv(csv, TZ);
    assert.equal(rows.length, 1);
    assert.deepEqual(errors.map((e) => e.line), [3, 4, 5]);
    assert.match(errors[0].message, /valid WhatsApp number/);
    assert.match(errors[1].message, /Last visit/);
    assert.match(errors[2].message, /Name/);
  });

  it("requires name and phone columns, and lets the later duplicate win", () => {
    assert.match(parseContactsCsv("name,city\nA,Delhi", TZ).errors[0].message, /"name" and "phone"/);
    assert.match(parseContactsCsv("", TZ).errors[0].message, /empty/);
    const { rows } = parseContactsCsv("name,phone,service\nA,9876543210,One\nA2,09876543210,Two", TZ);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].value.treatment, "Two");
  });
});

describe("messages", () => {
  it("writes the three kinds in English with the details filled in", () => {
    const appt = buildMessage("appointment", contact({ treatment: "laser", appointmentAt: "2026-10-15T11:00:00.000Z" }), "en", "SmileCare", TZ);
    assert.match(appt, /^Hello Priya, this is a reminder from SmileCare about your laser appointment on .*4:30/i);
    const follow = buildMessage("followup", contact({ followUpOn: "2026-10-14" }), "en", "SmileCare", TZ);
    assert.match(follow, /follow-up is due \(.*14.*\)/i);
    const recall = buildMessage("recall", contact({ treatment: "braces" }), "en", "SmileCare", TZ);
    assert.match(recall, /visit again for braces/);
  });

  it("writes Hindi in Devanagari", () => {
    for (const kind of ["appointment", "followup", "recall"] as const) {
      const m = buildMessage(kind, contact({ appointmentAt: "2026-10-15T11:00:00.000Z", followUpOn: "2026-10-14" }), "hi", "SmileCare", TZ);
      assert.match(m, /^नमस्ते Priya जी/, kind);
      assert.ok(m.includes("SmileCare"));
      assert.doesNotMatch(m, /undefined|\$\{/);
    }
  });

  it("never promises or promotes", () => {
    for (const language of ["en", "hi"] as const) {
      for (const kind of ["appointment", "followup", "recall"] as const) {
        const m = buildMessage(kind, contact({ appointmentAt: "2026-10-15T11:00:00.000Z", followUpOn: "2026-10-14" }), language, "SmileCare", TZ);
        assert.doesNotMatch(m, /\b(best|guarantee|discount|offer|% off|free)\b|सबसे|गारंटी|छूट|ऑफर/i, m);
      }
    }
  });
});

describe("daily list", () => {
  it("lists nothing for people with nothing due", () => {
    assert.deepEqual(list([contact(), contact({ id: "c2", lastVisitOn: "2026-10-01", recallAfterDays: 90 }), contact({ id: "c3", followUpOn: "2026-10-15" })]), []);
  });

  it("shows appointments today and tomorrow, not later or already past", () => {
    const at = (iso: string) => contact({ id: iso, appointmentAt: iso });
    const items = list([at("2026-10-14T10:00:00Z"), at("2026-10-15T05:00:00Z"), at("2026-10-16T05:00:00Z"), at("2026-10-14T04:00:00Z")]);
    assert.deepEqual(items.map((i) => [i.contact.id, i.reason]), [
      ["2026-10-14T10:00:00Z", "Appointment today"],
      ["2026-10-15T05:00:00Z", "Appointment tomorrow"],
    ]);
  });

  it("uses the workspace's calendar for 'tomorrow'", () => {
    // 20:00 UTC on the 14th is already the 15th in IST, so for a visit at 03:00 UTC on the 15th (08:30 IST) it is "today" once IST rolls over.
    const late = new Date("2026-10-14T20:00:00Z");
    const items = buildDueList([contact({ appointmentAt: "2026-10-15T03:00:00Z" })], [], { now: late, timeZone: TZ, clinic: "C" });
    assert.equal(items[0].reason, "Appointment today");
  });

  it("flags follow-ups due today or overdue, most overdue first", () => {
    const items = list([contact({ id: "a", name: "A", followUpOn: TODAY }), contact({ id: "b", name: "B", followUpOn: "2026-10-09" })]);
    assert.deepEqual(items.map((i) => [i.contact.id, i.overdueDays, i.reason]), [
      ["b", 5, "Follow-up 5 days overdue"],
      ["a", 0, "Follow-up due today"],
    ]);
  });

  it("recalls people once their return interval has passed", () => {
    const items = list([contact({ lastVisitOn: "2026-04-01", recallAfterDays: 180 })]);
    assert.equal(items[0].kind, "recall");
    assert.equal(items[0].overdueDays, 16);
    assert.equal(items[0].reason, "Last visit 196 days ago");
  });

  it("gives each person one nudge: appointment, then follow-up, then recall", () => {
    const base = { followUpOn: "2026-10-01", lastVisitOn: "2026-01-01", recallAfterDays: 90 };
    assert.equal(list([contact({ ...base, appointmentAt: "2026-10-15T05:00:00Z" })])[0].kind, "appointment");
    assert.equal(list([contact(base)])[0].kind, "followup");
    assert.equal(list([contact({ ...base, followUpOn: null })])[0].kind, "recall");
  });

  it("does not chase someone already booked for later", () => {
    assert.deepEqual(list([contact({ followUpOn: "2026-10-01", lastVisitOn: "2026-01-01", recallAfterDays: 90, appointmentAt: "2026-10-30T05:00:00Z" })]), []);
  });

  it("never lists people who opted out", () => {
    assert.deepEqual(list([contact({ followUpOn: TODAY, optedOutAt: NOW.toISOString() })]), []);
  });

  it("holds a person back after a message until the cooldown ends", () => {
    const c = contact({ followUpOn: "2026-10-01" });
    assert.equal(list([c], [outreach("c1", "followup", COOLDOWN_HOURS.followup - 1)]).length, 0);
    assert.equal(list([c], [outreach("c1", "followup", COOLDOWN_HOURS.followup + 1)]).length, 1);
    // A different kind of message, or another person's, does not count.
    assert.equal(list([c], [outreach("c1", "recall", 1), outreach("c2", "followup", 1)]).length, 1);
  });

  it("attaches the message and a WhatsApp link", () => {
    const [item] = list([contact({ language: "hi", followUpOn: TODAY })]);
    assert.ok(item.message.startsWith("नमस्ते Priya जी"));
    assert.ok(item.whatsappUrl.startsWith("https://wa.me/919876543210?text="));
    assert.equal(decodeURIComponent(item.whatsappUrl.split("?text=")[1]), item.message);
  });
});

describe("review requests", () => {
  const REVIEW = "https://g.page/r/abc123/review";
  const withLink = (contacts: RetentionContact[], history: RetentionOutreach[] = []) => buildDueList(contacts, history, { now: NOW, timeZone: TZ, clinic: "SmileCare", reviewUrl: REVIEW });

  it("asks people who visited in the last few days, only when the business has a review link", () => {
    const visited = (id: string, on: string) => contact({ id, name: id, lastVisitOn: on });
    const items = withLink([visited("today", TODAY), visited("three", "2026-10-11"), visited("four", "2026-10-10"), visited("future", "2026-10-15")]);
    assert.deepEqual(items.map((i) => [i.contact.id, i.kind, i.reasonDays]), [
      ["three", "review", 3],
      ["today", "review", 0],
    ]);
    assert.equal(items[1].reason, "Visited today");
    assert.deepEqual(list([visited("today", TODAY)]), [], "no link, no review requests");
  });

  it("puts the link in the message, in English and Hindi, asking for honest feedback", () => {
    const [en] = withLink([contact({ lastVisitOn: TODAY })]);
    assert.equal(en.message, `Hello Priya, thank you for visiting SmileCare. If you have a minute, we would value your honest feedback on Google: ${REVIEW} Thank you.`);
    const [hi] = withLink([contact({ lastVisitOn: TODAY, language: "hi" })]);
    assert.ok(hi.message.startsWith("नमस्ते Priya जी") && hi.message.includes(REVIEW));
  });

  it("asks neutrally: no stars, rewards or 'happy patients', and nothing the clinic rules flag", () => {
    for (const language of ["en", "hi"] as const) {
      const m = buildMessage("review", contact(), language, "SmileCare", TZ, REVIEW);
      assert.doesNotMatch(m, /star|★|reward|discount|free|happy|positive|best|सितार|इनाम|छूट|खुश/i, m);
      assert.deepEqual(checkCompliance([m], "nmc-india"), [], m);
    }
  });

  it("asks a person at most once in six months, and gives way to follow-ups", () => {
    const c = contact({ lastVisitOn: TODAY });
    assert.equal(withLink([c], [outreach("c1", "review", 24 * 179)]).length, 0);
    assert.equal(withLink([c], [outreach("c1", "review", 24 * 181)]).length, 1);
    assert.equal(withLink([contact({ lastVisitOn: TODAY, followUpOn: TODAY })])[0].kind, "followup");
    // Once asked, a recall that is due is not hidden by the review rule.
    assert.equal(withLink([contact({ lastVisitOn: "2026-10-12", recallAfterDays: 1 })], [outreach("c1", "review", 1)])[0].kind, "recall");
  });

  it("fills the review link into an approved template's fourth variable", () => {
    assert.deepEqual(templateVariables("review", contact({ treatment: "Cleaning" }), "en", "SmileCare", TZ, REVIEW), ["Priya", "SmileCare", "Cleaning", REVIEW]);
  });
});

describe("store", () => {
  const input = (phone: string, name = "Priya") => {
    const r = validateContactInput({ name, phone });
    assert.ok(r.ok);
    return r.value;
  };

  it("keeps workspaces apart", async () => {
    const store = new MemoryRetentionStore();
    const a = await store.createContact("wsA", input("9876543210"), "en");
    await store.createContact("wsB", input("9876543210", "Other"), "en");
    assert.equal((await store.listContacts("wsA")).length, 1);
    assert.equal(await store.getContact("wsB", a.id), null);
    assert.equal(await store.updateContact("wsB", a.id, { name: "Hacked" }), null);
    await store.deleteContact("wsB", a.id);
    assert.ok(await store.getContact("wsA", a.id));
    assert.equal(await store.recordOutreach("wsB", { contactId: a.id, kind: "recall", language: "en", message: "x" }), null);
  });

  it("rejects a duplicate phone, on create and on edit", async () => {
    const store = new MemoryRetentionStore();
    await store.createContact("w", input("9876543210"), "en");
    const other = await store.createContact("w", input("9876543211", "Other"), "en");
    await assert.rejects(store.createContact("w", input("09876543210"), "en"), DuplicateContactError);
    await assert.rejects(store.updateContact("w", other.id, { phone: "919876543210" }), DuplicateContactError);
  });

  it("applies the workspace default language only when none is given", async () => {
    const store = new MemoryRetentionStore();
    assert.equal((await store.createContact("w", input("9876543210"), "hi")).language, "hi");
    const explicit = validateContactInput({ name: "A", phone: "9876543211", language: "en" });
    assert.ok(explicit.ok);
    assert.equal((await store.createContact("w", explicit.value, "hi")).language, "en");
  });

  it("opts out and back in", async () => {
    const store = new MemoryRetentionStore();
    const c = await store.createContact("w", input("9876543210"), "en");
    assert.ok((await store.updateContact("w", c.id, { optedOut: true }))?.optedOutAt);
    assert.equal((await store.updateContact("w", c.id, { optedOut: false }))?.optedOutAt, null);
  });

  it("import updates by phone, keeps what blank cells leave out, and never clears an opt-out", async () => {
    const store = new MemoryRetentionStore();
    const first = parseContactsCsv("name,phone,service,follow up\nPriya,9876543210,Laser,01/10/2026", TZ).rows.map((r) => r.value);
    assert.deepEqual(await store.upsertContacts("w", first, "en"), { created: 1, updated: 0 });
    const [c] = await store.listContacts("w");
    await store.updateContact("w", c.id, { optedOut: true });
    const second = parseContactsCsv("name,phone,service,follow up\nPriya S,+91 98765 43210,,\nNew,9876543211,Acne,", TZ).rows.map((r) => r.value);
    assert.deepEqual(await store.upsertContacts("w", second, "en"), { created: 1, updated: 1 });
    const updated = await store.getContact("w", c.id);
    assert.equal(updated?.name, "Priya S");
    assert.equal(updated?.treatment, "Laser");
    assert.equal(updated?.followUpOn, "2026-10-01");
    assert.ok(updated?.optedOutAt);
  });

  it("deleting a contact removes its history", async () => {
    const store = new MemoryRetentionStore();
    const c = await store.createContact("w", input("9876543210"), "en");
    await store.recordOutreach("w", { contactId: c.id, kind: "recall", language: "en", message: "x" });
    await store.deleteContact("w", c.id);
    assert.equal((await store.listOutreach("w", new Date(0))).length, 0);
  });

  it("seeds a demo list that has something in every group", async () => {
    const store = new MemoryRetentionStore();
    await seedDemoContacts(store, "demo", TZ, NOW);
    const items = buildDueList(await store.listContacts("demo"), [], { now: NOW, timeZone: TZ, clinic: "SmileCare" });
    assert.deepEqual([...new Set(items.map((i) => i.kind))].sort(), ["appointment", "followup", "recall"]);
    assert.ok(!items.some((i) => i.contact.name === "Farah Khan"), "the opted-out demo patient is not listed");
  });
});
