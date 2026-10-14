/** Interface translations: every English key has Hindi, placeholders match, and lookups fall back safely. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CATALOGS, createT, interpolate, resolveLocale } from "../src/lib/i18n";
import { en } from "../src/lib/i18n/messages/en";
import { hi } from "../src/lib/i18n/messages/hi";
import { navMessageKeys, type NavKey } from "../src/lib/nav-keys";
import { INDUSTRIES } from "../src/lib/types";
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
    const keepEnglish = new Set(["common.english", "language.switchTo", "onboarding.language.hindiHint", "onboarding.language.english", "onboarding.contact.phonePlaceholder"]);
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
