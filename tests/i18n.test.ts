/** Interface translations: every English key has Hindi, placeholders match, and lookups fall back safely. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CATALOGS, createT, interpolate, resolveLocale } from "../src/lib/i18n";
import { en } from "../src/lib/i18n/messages/en";
import { hi, HI_NEEDS_NATIVE_REVIEW } from "../src/lib/i18n/messages/hi";
import { navMessageKeys, type NavKey } from "../src/lib/nav-keys";
import { buildDueList } from "../src/lib/retention/queue";
import type { DueReasonCode, RetentionContact } from "../src/lib/retention/types";
import { stageLabels } from "../src/components/generator/post/model";
import { ASSET_TYPES, CONTENT_CATEGORIES, CONTENT_FORMATS, GENERATION_STAGES, INDUSTRIES } from "../src/lib/types";
import { UPLOADABLE_ASSET_TYPES } from "../src/lib/assets/upload";
import { devanagariShare } from "../src/lib/workspace/language";

function flatten(node: unknown, prefix = ""): Record<string, string> {
  if (typeof node === "string") return { [prefix]: node };
  return Object.entries(node as Record<string, unknown>).reduce((acc, [k, v]) => ({ ...acc, ...flatten(v, prefix ? `${prefix}.${k}` : k) }), {} as Record<string, string>);
}
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("Catalogs", () => {
  const E = flatten(en);
  const H = flatten(hi);

  it("has the same keys in English and Hindi", () => {
    assert.deepEqual(Object.keys(H).sort(), Object.keys(E).sort());
  });

  it("uses the same placeholders in both languages", () => {
    for (const key of Object.keys(E)) assert.deepEqual(placeholders(H[key]), placeholders(E[key]), key);
  });

  it("has no empty strings, and Hindi strings are really Hindi (apart from names kept in English)", () => {
    const keepEnglish = new Set(["common.english", "language.switchTo", "onboarding.language.hindiHint", "onboarding.language.english", "onboarding.contact.phonePlaceholder", "ideas.badgeAi", "landing.compare.sitareTitle"]);
    for (const [key, text] of Object.entries(H)) {
      assert.ok(text.trim().length > 0, `${key} is empty`);
      assert.ok(E[key].trim().length > 0, `${key} is empty in English`);
      if (!keepEnglish.has(key)) assert.ok(devanagariShare(text) >= 0.3, `${key}: "${text}" is not Hindi`);
    }
  });

  it("names every industry in both languages", () => {
    for (const { value } of INDUSTRIES) {
      assert.ok(E[`industries.${value}`], `en ${value}`);
      assert.ok(H[`industries.${value}`], `hi ${value}`);
    }
  });

  it("translates every navigation item, label and description", () => {
    const keys: NavKey[] = ["dashboard", "analytics", "ideas", "trends", "predict", "competitors", "calendar", "generator", "strategist", "assets", "settings"];
    for (const k of keys) {
      const { label, description } = navMessageKeys(k);
      for (const key of [label, description]) {
        assert.ok(E[key], `en ${key}`);
        assert.ok(H[key], `hi ${key}`);
      }
    }
  });

  it("covers every key the retention, post, ideas, assets and landing screens look up by value", () => {
    const need = (key: string) => {
      assert.ok(E[key], `en ${key}`);
      assert.ok(H[key], `hi ${key}`);
    };
    for (const stage of GENERATION_STAGES) {
      for (const part of ["doing", "done"]) for (const group of ["stages", "videoStages"]) need(`post.${group}.${stage}.${part}`);
    }
    for (const group of ["stages", "videoStages"]) need(`post.${group}.image_generation.skipped`);
    for (const f of CONTENT_FORMATS) need(`ideas.formats.${f}`);
    for (const c of CONTENT_CATEGORIES) need(`ideas.categories.${c}`);
    for (const l of ["Exploding", "Early Opportunity", "Growing", "Rising"]) need(`ideas.trendLabels.${l}`);
    for (const t of ASSET_TYPES) need(`assets.types.${t}`);
    need("assets.types.all");
    for (const t of UPLOADABLE_ASSET_TYPES) need(`assets.hints.${t}`);
    for (const code of ["appointmentToday", "appointmentTomorrow", "followupToday", "followupOverdue", "recallSince"] satisfies DueReasonCode[]) {
      need(`retention.reason${code.charAt(0).toUpperCase()}${code.slice(1)}`);
    }
    for (const part of ["Post", "Video"]) {
      for (const key of ["wordsHint", "photoTitle", "photoHint", "designTitle", "designHint", "designPlaceholder", "rewriteHint"]) need(`post.change.${key}${part}`);
    }
  });

  it("marks the unreviewed Hindi sections, and only sections that exist", () => {
    assert.ok(HI_NEEDS_NATIVE_REVIEW.length > 0);
    for (const section of HI_NEEDS_NATIVE_REVIEW) {
      assert.ok(Object.keys(H).some((k) => k.startsWith(`${section}.`)), `${section} is not a catalog section`);
    }
    for (const section of ["retention", "post", "ideas", "assets", "landing"]) assert.ok(HI_NEEDS_NATIVE_REVIEW.includes(section as never), `${section} should await review`);
  });

  it("exposes both catalogs", () => {
    assert.equal(CATALOGS.en, en);
    assert.equal(CATALOGS.hi, hi);
  });
});

describe("Translating", () => {
  it("translates and fills placeholders", () => {
    assert.equal(createT("en")("onboarding.step", { n: 2, total: 6 }), "Step 2 of 6");
    assert.equal(createT("hi")("onboarding.step", { n: 2, total: 6 }), "चरण 2 / 6");
    assert.equal(createT("hi")("common.continue"), "आगे बढ़ें");
  });

  it("leaves a placeholder visible when no value is given, and ignores unused values", () => {
    assert.equal(interpolate("Hi {name}!", {}), "Hi {name}!");
    assert.equal(interpolate("Hi {name}!", { name: "Asha", extra: 1 }), "Hi Asha!");
    assert.equal(interpolate("No placeholders"), "No placeholders");
  });

  it("falls back to the key itself for an unknown key rather than throwing", () => {
    assert.equal(createT("hi")("does.not.exist" as never), "does.not.exist");
  });
});

describe("Screens built from the catalog", () => {
  it("words each retention reason in both languages", () => {
    const now = new Date("2026-10-14T06:00:00Z");
    const base: RetentionContact = {
      id: "c1",
      workspaceId: "w1",
      name: "Asha Rao",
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
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    const contacts: RetentionContact[] = [
      { ...base, id: "a", appointmentAt: "2026-10-14T10:00:00Z" },
      { ...base, id: "b", followUpOn: "2026-10-11" },
      { ...base, id: "c", lastVisitOn: "2026-07-01", recallAfterDays: 30 },
    ];
    const items = buildDueList(contacts, [], { now, timeZone: "Asia/Kolkata", clinic: "Test Clinic" });
    assert.deepEqual(new Set(items.map((i) => i.reasonCode)), new Set(["appointmentToday", "followupOverdue", "recallSince"]));
    const overdue = items.find((i) => i.reasonCode === "followupOverdue")!;
    assert.equal(overdue.reasonDays, 3);
    assert.equal(createT("en")("retention.reasonFollowupOverdue", { n: overdue.reasonDays }), "Follow-up 3 days overdue");
    assert.match(createT("hi")("retention.reasonFollowupOverdue", { n: overdue.reasonDays }), /3/);
    assert.equal(overdue.reason, "Follow-up 3 days overdue", "the English reason is kept for logs and tests");
  });

  it("builds stage labels in the chosen language", () => {
    const en = stageLabels("image_post", createT("en"));
    const hindi = stageLabels("video", createT("hi"));
    assert.equal(en.script.doing, "Writing the words");
    assert.equal(en.image_generation.skipped, "Using your own photo");
    assert.notEqual(hindi.script.doing, en.script.doing);
    assert.ok(devanagariShare(hindi.composition.doing) > 0.5);
    for (const stage of GENERATION_STAGES) assert.ok(hindi[stage].done.trim() && en[stage].done.trim());
  });
});

describe("Choosing the locale", () => {
  it("prefers the cookie, then a Hindi browser, then English", () => {
    assert.equal(resolveLocale("hi", "en-US"), "hi");
    assert.equal(resolveLocale("en", "hi-IN"), "en");
    assert.equal(resolveLocale(undefined, "hi-IN,hi;q=0.9,en;q=0.8"), "hi");
    assert.equal(resolveLocale(undefined, "hi"), "hi");
    assert.equal(resolveLocale(undefined, "en-GB,en;q=0.9"), "en");
    assert.equal(resolveLocale("fr", null), "en", "an unknown cookie value is ignored");
    assert.equal(resolveLocale(undefined), "en");
    assert.equal(resolveLocale(undefined, "his"), "en", "'his' is not Hindi");
  });
});
