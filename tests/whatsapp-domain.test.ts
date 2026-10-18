/**
 * WhatsApp marketing: the pure domain rules. Consent and eligibility, audience selection, template
 * variables, contact validation and CSV import, forward-only delivery status, failure classification
 * (what is safe to retry) and cost estimates.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isOptOutText, mergeConsent, parseConsentCell, contactEligibility, selectRecipients } from "../src/lib/whatsapp/consent";
import { backoffMs, classifyFailure, isAccountLevelFailure, MAX_ATTEMPTS } from "../src/lib/whatsapp/errors";
import { parseContactsCsv } from "../src/lib/whatsapp/import";
import { actualCost, estimateCost, resolvePricing } from "../src/lib/whatsapp/pricing";
import { advanceRecipientStatus } from "../src/lib/whatsapp/status";
import { checkVariableSpecs, countPlaceholders, renderTemplate, resolveVariables, sanitizeParameter, validateMediaUrl } from "../src/lib/whatsapp/templates";
import type { WaContact } from "../src/lib/whatsapp/types";
import { validateContactInput } from "../src/lib/whatsapp/validate";

function contact(over: Partial<WaContact> = {}): WaContact {
  return {
    id: "c1",
    workspaceId: "w1",
    name: "Priya Sharma",
    phone: "919876543210",
    source: "manual",
    tags: [],
    metadata: {},
    consentStatus: "opted_in",
    consentAt: "2026-09-01T00:00:00.000Z",
    consentSource: "signup form",
    optedOutAt: null,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    ...over,
  };
}

describe("consent and eligibility", () => {
  it("only opted-in contacts with a valid phone are eligible", () => {
    assert.deepEqual(contactEligibility(contact()), { eligible: true });
    assert.deepEqual(contactEligibility(contact({ consentStatus: "unknown" })), { eligible: false, reason: "no_consent" });
    assert.deepEqual(contactEligibility(contact({ consentStatus: "opted_out" })), { eligible: false, reason: "opted_out" });
    assert.deepEqual(contactEligibility(contact({ phone: "12345" })), { eligible: false, reason: "invalid_phone" });
  });

  it("an opt-out timestamp wins even when the status still says opted_in", () => {
    assert.deepEqual(contactEligibility(contact({ optedOutAt: "2026-10-01T00:00:00.000Z" })), { eligible: false, reason: "opted_out" });
  });

  it("selectRecipients applies the audience, reports skips with reasons, and sends once per phone", () => {
    const list = [
      contact({ id: "a", tags: ["vip"] }),
      contact({ id: "b", phone: "919876543211", tags: ["vip"], consentStatus: "unknown" }),
      contact({ id: "c", phone: "919876543212", tags: ["new"] }),
      contact({ id: "d", phone: "919876543213", tags: ["vip"], optedOutAt: "2026-10-01T00:00:00.000Z" }),
      contact({ id: "e", tags: ["vip"] }), // same phone as "a"
    ];
    const vip = selectRecipients(list, { type: "tags", tags: ["vip"] });
    assert.deepEqual(vip.eligible.map((c) => c.id), ["a"]);
    assert.deepEqual(vip.skipped.map((s) => [s.contact.id, s.reason]), [["b", "no_consent"], ["d", "opted_out"], ["e", "duplicate_phone"]]);
    assert.deepEqual(selectRecipients(list, { type: "all" }).eligible.map((c) => c.id), ["a", "c"]);
    assert.equal(selectRecipients(list, { type: "tags", tags: [] }).eligible.length, 0);
  });

  it("mergeConsent never clears an opt-out or downgrades consent from a file", () => {
    assert.equal(mergeConsent("opted_out", "opted_in"), "opted_out");
    assert.equal(mergeConsent("opted_in", "unknown"), "opted_in");
    assert.equal(mergeConsent("opted_in", undefined), "opted_in");
    assert.equal(mergeConsent("unknown", "opted_in"), "opted_in");
    assert.equal(mergeConsent("opted_in", "opted_out"), "opted_out");
  });

  it("consent cells are never inferred", () => {
    assert.equal(parseConsentCell("Yes"), "opted_in");
    assert.equal(parseConsentCell("opted out"), "opted_out");
    assert.equal(parseConsentCell(""), "unknown");
    assert.equal(parseConsentCell("maybe"), "unknown");
    assert.equal(parseConsentCell(undefined), "unknown");
  });

  it("opt-out text is the whole message, not a sentence containing a keyword", () => {
    for (const t of ["STOP", " stop ", "Unsubscribe", "stop.", "बंद करें", "Opt out"]) assert.equal(isOptOutText(t), true, t);
    for (const t of ["please don't stop the offers", "stop by tomorrow?", "hello", ""]) assert.equal(isOptOutText(t), false, t);
  });
});

describe("template variables", () => {
  it("counts placeholders and renders them", () => {
    assert.equal(countPlaceholders("Hi {{1}}, {{2}} off at {{ 3 }}"), 3);
    assert.equal(countPlaceholders("No variables"), 0);
    assert.equal(renderTemplate("Hi {{1}}, {{2}} off", ["Priya", "20%"]), "Hi Priya, 20% off");
    assert.equal(renderTemplate("Hi {{1}} {{2}}", ["Priya"]), "Hi Priya {{2}}");
  });

  it("resolves variables from the contact, metadata and literals", () => {
    const c = contact({ metadata: { city: "Pune" } });
    const r = resolveVariables(
      [
        { source: "contact.firstName", value: "" },
        { source: "contact.meta", value: "city" },
        { source: "literal", value: "20% off" },
      ],
      c,
    );
    assert.deepEqual(r, { ok: true, values: ["Priya", "Pune", "20% off"] });
  });

  it("reports the missing variable, or uses the fallback", () => {
    const c = contact();
    assert.deepEqual(resolveVariables([{ source: "literal", value: "x" }, { source: "contact.meta", value: "city" }], c), { ok: false, missingIndex: 2 });
    assert.deepEqual(resolveVariables([{ source: "contact.meta", value: "city", fallback: "your city" }], c), { ok: true, values: ["your city"] });
  });

  it("sanitises values Meta would reject", () => {
    assert.equal(sanitizeParameter("line one\nline two\t\tx"), "line one line two x");
    assert.equal(sanitizeParameter("a       b"), "a   b");
    assert.equal(sanitizeParameter("x".repeat(2000)).length, 1024);
  });

  it("checks specs against the template", () => {
    assert.match(checkVariableSpecs([], 2) ?? "", /2 variables/);
    assert.match(checkVariableSpecs([{ source: "literal", value: " " }], 1) ?? "", /needs a value/);
    assert.equal(checkVariableSpecs([{ source: "contact.name", value: "" }], 1), null);
  });

  it("media must be a public https URL", () => {
    assert.equal(validateMediaUrl("https://cdn.example.com/offer.jpg"), null);
    assert.match(validateMediaUrl("http://cdn.example.com/offer.jpg") ?? "", /https/);
    assert.match(validateMediaUrl("https://localhost/x.png") ?? "", /public/);
    assert.match(validateMediaUrl("https://192.168.1.4/x.png") ?? "", /public/);
    assert.match(validateMediaUrl("not a url") ?? "", /URL/);
  });
});

describe("contact validation and import", () => {
  const now = new Date("2026-10-19T10:00:00Z");

  it("accepts a valid contact and normalises the phone and tags", () => {
    const r = validateContactInput({ name: " Priya ", phone: "98765 43210", tags: ["VIP", "vip", "Pune City"], consentStatus: "opted_in", consentSource: "in-store" }, now);
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.value.phone, "919876543210");
      assert.deepEqual(r.value.tags, ["vip", "pune-city"]);
      assert.equal(r.value.consentAt, now.toISOString());
    }
  });

  it("defaults consent to unknown and requires a source for opt-in", () => {
    const r = validateContactInput({ name: "A", phone: "9876543210" }, now);
    assert.equal(r.ok && r.value.consentStatus, "unknown");
    assert.equal(validateContactInput({ name: "A", phone: "9876543210", consentStatus: "opted_in" }, now).ok, false);
  });

  it("rejects bad names, phones, future consent dates and bad custom fields", () => {
    assert.equal(validateContactInput({ name: "", phone: "9876543210" }, now).ok, false);
    assert.equal(validateContactInput({ name: "A", phone: "123" }, now).ok, false);
    assert.equal(validateContactInput({ name: "A", phone: "9876543210", consentStatus: "opted_in", consentSource: "x", consentAt: "2030-01-01" }, now).ok, false);
    assert.equal(validateContactInput({ name: "A", phone: "9876543210", metadata: { "1bad": "x" } }, now).ok, false);
    assert.equal(validateContactInput({ name: "A", phone: "9876543210", consentStatus: "yes" }, now).ok, false);
  });

  it("imports a CSV with row-level errors, duplicate detection and no inferred consent", () => {
    const csv = [
      "Name,Mobile,Consent,Consent source,Tags,City",
      "Priya,98765 43210,yes,signup form,vip;pune,Pune",
      "Rahul,91234 56780,,,,Mumbai",
      "Bad Phone,123,yes,,,",
      "Priya Again,+91 98765 43210,yes,,,",
      "Opted Out,90000 11111,no,,,",
    ].join("\n");
    const r = parseContactsCsv(csv, now);
    assert.equal(r.valid.length, 3);
    assert.equal(r.duplicatesInFile, 1);
    assert.deepEqual(r.errors.map((e) => e.line), [4, 5]);
    const [priya, rahul, out] = r.valid;
    assert.equal(priya.consentStatus, "opted_in");
    assert.equal(priya.consentSource, "signup form");
    assert.deepEqual(priya.tags, ["vip", "pune"]);
    assert.deepEqual(priya.metadata, { City: "Pune" });
    assert.equal(rahul.consentStatus, "unknown");
    assert.equal(out.consentStatus, "opted_out");
  });

  it("a yes without a source is recorded as a csv import", () => {
    const r = parseContactsCsv("name,phone,consent\nA,9876543210,yes", now);
    assert.equal(r.valid[0].consentSource, "csv import");
  });

  it("rejects files without a phone column or rows", () => {
    assert.equal(parseContactsCsv("name,city\nA,B", now).errors.length, 1);
    assert.equal(parseContactsCsv("name,phone", now).errors.length, 1);
  });
});

describe("delivery status", () => {
  it("only moves forward and ignores callbacks for rows we have not submitted", () => {
    assert.equal(advanceRecipientStatus("submitted", "sent"), "sent");
    assert.equal(advanceRecipientStatus("sent", "delivered"), "delivered");
    assert.equal(advanceRecipientStatus("delivered", "sent"), null);
    assert.equal(advanceRecipientStatus("read", "delivered"), null);
    assert.equal(advanceRecipientStatus("submitted", "read"), "read");
    assert.equal(advanceRecipientStatus("queued", "delivered"), null);
    assert.equal(advanceRecipientStatus("sending", "delivered"), null);
  });

  it("failed ends an undelivered message but never a delivered one", () => {
    assert.equal(advanceRecipientStatus("sent", "failed"), "failed");
    assert.equal(advanceRecipientStatus("submitted", "failed"), "failed");
    assert.equal(advanceRecipientStatus("delivered", "failed"), null);
    assert.equal(advanceRecipientStatus("failed", "delivered"), null);
    assert.equal(advanceRecipientStatus("skipped", "sent"), null);
  });
});

describe("failure classification", () => {
  it("retries only failures that prove the message was not accepted", () => {
    assert.equal(classifyFailure({ httpStatus: 429, message: "", hadErrorBody: true }), "transient");
    assert.equal(classifyFailure({ httpStatus: 400, code: 130429, message: "", hadErrorBody: true }), "transient");
    assert.equal(classifyFailure({ httpStatus: 503, message: "", hadErrorBody: true }), "transient");
    assert.equal(classifyFailure({ httpStatus: 400, code: 131056, message: "", hadErrorBody: true }), "transient");
  });

  it("never retries a timeout or an unexplained 5xx: the send may have happened", () => {
    assert.equal(classifyFailure({ message: "timeout", hadErrorBody: false, network: true }), "unknown");
    assert.equal(classifyFailure({ httpStatus: 502, message: "", hadErrorBody: false }), "unknown");
  });

  it("treats rejected messages as permanent", () => {
    for (const code of [131026, 131049, 131047, 132000, 132001, 132012, 132015]) {
      assert.equal(classifyFailure({ httpStatus: 400, code, message: "", hadErrorBody: true }), "permanent", String(code));
    }
  });

  it("flags account-level failures", () => {
    assert.equal(isAccountLevelFailure({ code: 190 }), true);
    assert.equal(isAccountLevelFailure({ httpStatus: 401 }), true);
    assert.equal(isAccountLevelFailure({ code: 131026, httpStatus: 400 }), false);
  });

  it("backs off exponentially, capped", () => {
    assert.deepEqual([1, 2, 3].map(backoffMs), [30_000, 60_000, 120_000]);
    assert.equal(backoffMs(20), 15 * 60_000);
    assert.equal(MAX_ATTEMPTS, 3);
  });
});

describe("pricing", () => {
  it("has no estimate without a configured rate, and never invents one", () => {
    assert.equal(resolvePricing({}), null);
    assert.equal(resolvePricing({ WHATSAPP_PRICE_PER_MESSAGE: "abc" }), null);
    assert.equal(resolvePricing({ WHATSAPP_PRICE_PER_MESSAGE: "0" }), null);
    assert.equal(estimateCost(100, null), null);
    assert.equal(actualCost(50, null), null);
  });

  it("estimates and totals from the configured rate", () => {
    const p = resolvePricing({ WHATSAPP_PRICE_PER_MESSAGE: "0.7846", WHATSAPP_PRICE_CURRENCY: "inr" });
    assert.deepEqual(p, { perMessage: 0.7846, currency: "INR" });
    assert.equal(estimateCost(1000, p), 784.6);
    assert.equal(actualCost(250, p), 196.15);
    assert.equal(estimateCost(0, p), 0);
  });
});
