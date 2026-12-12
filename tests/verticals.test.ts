/** Vertical packs: complete in both languages, well-formed, and the seasonal picker. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CONTENT_CATEGORIES, INDUSTRIES } from "../src/lib/types";
import { checkCompliance, complianceDefaults } from "../src/lib/compliance";
import { FEATURES } from "../src/lib/features";
import { allowedCategories, getVertical, hasVerticalPack, seasonalTopics, type Localized } from "../src/lib/verticals";
import { devanagariShare } from "../src/lib/workspace/language";

const clinicIndustries = ["healthcare-skin", "healthcare-physician", "healthcare-dental", "healthcare-physio", "healthcare-homeopathy", "healthcare-ayurveda"] as const;

function localizedTexts(pack: ReturnType<typeof getVertical>): { where: string; text: Localized }[] {
  return [
    { where: "label", text: pack.label },
    ...pack.specialties.map((t, i) => ({ where: `specialties[${i}]`, text: t })),
    ...pack.services.map((t, i) => ({ where: `services[${i}]`, text: t })),
    ...pack.audiences.map((t, i) => ({ where: `audiences[${i}]`, text: t })),
    ...pack.goals.map((t, i) => ({ where: `goals[${i}]`, text: t })),
    ...pack.photoChecklist.map((p) => ({ where: `photo ${p.key}`, text: p.label })),
    ...pack.postTypes.flatMap((p) => [
      { where: `post ${p.id} label`, text: p.label },
      { where: `post ${p.id} starter`, text: p.starter },
      { where: `post ${p.id} hint`, text: p.hint },
    ]),
    ...pack.seasonal.map((s) => ({ where: `season ${s.id}`, text: s.topic })),
    ...Object.entries(pack.vocabulary).map(([key, text]) => ({ where: `vocabulary ${key}`, text: text! })),
  ];
}

describe("Vertical packs", () => {
  it("has a pack for each built clinic type and falls back for the rest", () => {
    for (const i of clinicIndustries) assert.equal(hasVerticalPack(i), true);
    assert.equal(hasVerticalPack("healthcare-clinic"), false);
    assert.equal(hasVerticalPack("restaurant"), false);
    for (const { value } of INDUSTRIES) {
      const pack = getVertical(value);
      assert.equal(pack.industry, value);
      assert.ok(pack.postTypes.length >= 4, `${value} has post types`);
      assert.ok(pack.photoChecklist.length >= 3, `${value} has a photo checklist`);
    }
  });

  it("is complete in English and Hindi, and the Hindi is really Devanagari", () => {
    for (const industry of clinicIndustries) {
      for (const { where, text } of localizedTexts(getVertical(industry))) {
        assert.ok(text.en.trim() && text.hi.trim(), `${industry} ${where}`);
        assert.ok(devanagariShare(text.hi) >= 0.5, `${industry} ${where}: "${text.hi}" is not Hindi`);
      }
    }
  });

  it("suggests nothing that the clinic advertising check would flag", () => {
    // With every rule on, including the AYUSH Drugs and Magic Remedies rules.
    const before = FEATURES.ayushRules;
    FEATURES.ayushRules = true;
    try {
      for (const industry of clinicIndustries) {
        const { ruleset } = complianceDefaults(industry);
        for (const { where, text } of localizedTexts(getVertical(industry))) {
          const found = checkCompliance([text.en, text.hi], ruleset).map((f) => f.ruleId);
          assert.deepEqual(found, [], `${industry} ${where}: "${text.en}" / "${text.hi}"`);
        }
      }
    } finally {
      FEATURES.ayushRules = before;
    }
  });

  it("has unique ids and valid months and dates", () => {
    for (const industry of clinicIndustries) {
      const pack = getVertical(industry);
      for (const list of [pack.postTypes.map((p) => p.id), pack.seasonal.map((s) => s.id), pack.photoChecklist.map((p) => p.key)]) assert.equal(new Set(list).size, list.length, industry);
      for (const s of pack.seasonal) {
        assert.ok(s.months.length > 0 && s.months.every((m) => m >= 1 && m <= 12), `${industry} ${s.id} months`);
        if (s.date) {
          const [m, d] = s.date.split("-").map(Number);
          assert.ok(m >= 1 && m <= 12 && d >= 1 && d <= 31 && s.months.includes(m), `${industry} ${s.id} date ${s.date}`);
        }
      }
    }
  });

  it("offers clinics no promotional, testimonial or before-after posts, and everything to other businesses", () => {
    // Clinics without a pack of their own (dental, other) fall under the same advertising rules.
    for (const industry of [...clinicIndustries, "healthcare-clinic"] as const) {
      const allowed = allowedCategories(industry, CONTENT_CATEGORIES);
      for (const hidden of ["promotional", "testimonial", "before-after"] as const) assert.ok(!allowed.includes(hidden), `${industry} hides ${hidden}`);
      assert.ok(allowed.includes("educational") && allowed.includes("faq"));
      const ids = getVertical(industry).postTypes.map((p) => p.id);
      assert.ok(!ids.includes("offer") && !ids.includes("testimonial"), `${industry} post types`);
    }
    assert.deepEqual(allowedCategories("restaurant", CONTENT_CATEGORIES), CONTENT_CATEGORIES);
  });
});

describe("Seasonal topics", () => {
  const ids = (industry: (typeof clinicIndustries)[number], iso: string, limit?: number, window?: number) => seasonalTopics(industry, new Date(`${iso}T00:00:00Z`), limit, window).map((s) => s.id);

  it("offers what is in season, e.g. monsoon skin care in July", () => {
    const july = ids("healthcare-skin", "2026-07-10");
    assert.ok(july.includes("monsoon-fungal") && july.includes("monsoon-hair"));
    assert.ok(!july.includes("winter-dry"));
  });

  it("puts a close awareness day first, and ignores one that is far away", () => {
    assert.equal(ids("healthcare-physician", "2026-11-10")[0], "diabetes-day");
    assert.ok(!ids("healthcare-physician", "2026-10-12", 10).includes("diabetes-day"), "a month ahead is outside the window");
    assert.equal(ids("healthcare-skin", "2026-06-25")[0], "vitiligo-day", "on the day itself");
    assert.ok(!ids("healthcare-skin", "2026-06-26", 10).includes("vitiligo-day"), "the day after is not next year's yet");
  });

  it("looks across the new year and respects the limit", () => {
    assert.ok(ids("healthcare-physician", "2026-12-25", 10, 120).includes("hypertension-day") === false);
    assert.ok(ids("healthcare-skin", "2026-07-10", 1).length <= 1);
    assert.deepEqual(seasonalTopics("restaurant", new Date("2026-07-10T00:00:00Z")), []);
  });

  it("knows the dental and physiotherapy seasons", () => {
    assert.ok(ids("healthcare-dental", "2026-10-25").includes("festival-sweets"));
    assert.equal(ids("healthcare-dental", "2026-03-18")[0], "oral-health-day");
    assert.ok(ids("healthcare-physio", "2026-01-10").includes("winter-joints"));
    assert.equal(ids("healthcare-physio", "2026-09-01")[0], "physio-day");
  });
});
