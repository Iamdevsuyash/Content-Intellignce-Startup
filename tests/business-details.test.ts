/** Business details: parsing stored JSON, partial updates, onboarding state and repository round-trips. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { StaticRepository } from "../src/lib/data/static-repository";
import { DEFAULT_DETAILS, type WorkspaceInput } from "../src/lib/types";
import { businessDetailsSchema, isOnboarded, mergeDetails, normalizeDetails, whatsappDigits } from "../src/lib/workspace/details";

const base: WorkspaceInput = {
  name: "Dr Rao's Skin Clinic",
  industry: "healthcare-skin",
  location: "Lucknow, Uttar Pradesh",
  description: "Skin and hair clinic",
  handle: "@raoskin",
  followers: 0,
  platforms: ["instagram"],
  timezone: "Asia/Kolkata",
};

describe("Business details", () => {
  it("fills every default for an empty or damaged stored value", () => {
    assert.deepEqual(normalizeDetails({}), DEFAULT_DETAILS);
    assert.deepEqual(normalizeDetails(null), DEFAULT_DETAILS);
    assert.deepEqual(normalizeDetails("garbage"), DEFAULT_DETAILS);
    assert.deepEqual(normalizeDetails({ hours: "not a list" }), DEFAULT_DETAILS, "invalid data falls back instead of throwing");
  });

  it("keeps the good parts when one field is damaged", () => {
    const d = normalizeDetails({
      contact: { phone: "9876543210" },
      team: [{ id: "t".repeat(60), name: "Dr X" }], // id too long: this field alone is dropped
      hours: [{ days: ["mon"], open: "10:00", close: "19:00" }],
      compliance: { ruleset: "nmc-india", aiMark: true, doctorFooter: true },
    });
    assert.equal(d.contact.phone, "9876543210");
    assert.equal(d.hours.length, 1);
    assert.equal(d.compliance.ruleset, "nmc-india", "the advertising rules survive a damaged doctor list");
    assert.deepEqual(d.team, []);
    assert.deepEqual(normalizeDetails([1, 2]), DEFAULT_DETAILS, "an array is not a details object");
  });

  it("keeps valid stored values and defaults the rest", () => {
    const d = normalizeDetails({ contact: { phone: "9876543210" }, team: [{ id: "t1", name: "Dr Rao", registrationNo: "UPMC 12345" }] });
    assert.equal(d.contact.phone, "9876543210");
    assert.equal(d.contact.whatsapp, "");
    assert.equal(d.team[0].showOnPosts, true);
    assert.deepEqual(d.specialties, []);
  });

  it("validates opening hours and languages", () => {
    const ok = businessDetailsSchema.safeParse({ hours: [{ days: ["mon", "tue"], open: "10:00", close: "19:00" }], customerLanguages: ["hi", "en"] });
    assert.equal(ok.success, true);
    assert.equal(businessDetailsSchema.safeParse({ hours: [{ days: ["mon"], open: "19:00", close: "10:00" }] }).success, false);
    assert.equal(businessDetailsSchema.safeParse({ hours: [{ days: ["mon"], open: "9am", close: "5pm" }] }).success, false);
    assert.equal(businessDetailsSchema.safeParse({ customerLanguages: ["fr"] }).success, false);
  });

  it("merges a partial update: lists replace, small records merge", () => {
    const start = mergeDetails(DEFAULT_DETAILS, { contact: { ...DEFAULT_DETAILS.contact, phone: "111" }, specialties: ["Acne"] });
    const next = mergeDetails(start, { contact: { whatsapp: "222" } as never, specialties: ["Hair fall"] });
    assert.equal(next.contact.phone, "111", "untouched contact fields stay");
    assert.equal(next.contact.whatsapp, "222");
    assert.deepEqual(next.specialties, ["Hair fall"]);
    assert.equal(mergeDetails(start, undefined), start);
  });

  it("treats workspaces from before onboarding as set up, and new ones as in progress until finished", () => {
    assert.equal(isOnboarded({ details: DEFAULT_DETAILS }), true, "legacy rows have step 0");
    assert.equal(isOnboarded({ details: mergeDetails(DEFAULT_DETAILS, { onboarding: { step: 2, completedAt: null } }) }), false);
    assert.equal(isOnboarded({ details: mergeDetails(DEFAULT_DETAILS, { onboarding: { step: 2, completedAt: "2026-10-12T10:00:00Z" } }) }), true);
  });

  it("builds WhatsApp numbers with India's country code", () => {
    assert.equal(whatsappDigits("98765 43210"), "919876543210");
    assert.equal(whatsappDigits("+91 98765-43210"), "919876543210");
    assert.equal(whatsappDigits("098765 43210"), "919876543210");
  });

  it("round-trips through the repository without sharing state between workspaces", async () => {
    const repo = new StaticRepository();
    const a = await repo.createWorkspace("usr_a", { ...base, details: { specialties: ["Acne"], onboarding: { step: 1, completedAt: null } } });
    const b = await repo.createWorkspace("usr_b", base);
    assert.deepEqual(a.details.specialties, ["Acne"]);
    assert.deepEqual(b.details, DEFAULT_DETAILS);

    const updated = await repo.updateWorkspace(a.id, { details: { contact: { phone: "9876543210" } as never } });
    assert.equal(updated.details.contact.phone, "9876543210");
    assert.deepEqual(updated.details.specialties, ["Acne"], "other details survive a partial update");
    assert.deepEqual((await repo.getWorkspace(b.id))?.details, DEFAULT_DETAILS);
    assert.deepEqual(DEFAULT_DETAILS.contact, { phone: "", whatsapp: "", email: "", website: "", mapsUrl: "", reviewUrl: "" }, "defaults are never mutated");
  });
});
