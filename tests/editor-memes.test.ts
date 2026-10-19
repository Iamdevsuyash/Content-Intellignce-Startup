/** Meme card library: valid and bilingual for every card, plain-keyword suggestions, the request schema. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MEME_SIZES, MEME_TEMPLATES, composeMeme, hasWording, matchMemes, memeBodySchema, memeById, missingMemeFields } from "../src/lib/editor/meme-templates";
import { FIELD_MAX_CHARS, MAX_FIELDS } from "../src/lib/editor/types";
import { en } from "../src/lib/i18n/messages/en";
import type { CardBusiness } from "../src/lib/editor/templates";

const shop: CardBusiness = { name: "Sharma Sweets", handle: "sharmasweets", place: "Delhi", language: "en" };
const hindi: CardBusiness = { ...shop, language: "hi" };
const get = (key: string) => key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
const sample = (id: string) => Object.fromEntries(memeById(id)!.fields.map((fd) => [fd.key, `x ${fd.key}`]));
const cards = (language: CardBusiness) => (id: string) => composeMeme(id, sample(id), language)!;
const strings = (c: ReturnType<typeof composeMeme>): string[] => {
  if (!c) return [];
  if (c.layout === "stack") return c.lines.map((l) => l.text);
  if (c.layout === "split") return [...c.panels.flatMap((p) => [p.label, p.caption]), c.divider ?? ""];
  if (c.layout === "top-bottom") return [c.top, c.bottom];
  return [c.caption];
};

describe("Meme library", () => {
  it("has about eight text cards and four drawn formats, each with a unique id and a licence", () => {
    assert.equal(new Set(MEME_TEMPLATES.map((t) => t.id)).size, MEME_TEMPLATES.length);
    assert.equal(MEME_TEMPLATES.filter((t) => t.kind === "text").length, 8);
    assert.equal(MEME_TEMPLATES.filter((t) => t.kind === "format").length, 4);
    for (const t of MEME_TEMPLATES) assert.equal(t.licence, "own", t.id);
  });

  it("keeps blanks to four, required ones first, with text for every label", () => {
    for (const t of MEME_TEMPLATES) {
      assert.ok(t.fields.length >= 1 && t.fields.length <= MAX_FIELDS, t.id);
      assert.ok(t.fields.some((fd) => fd.required), `${t.id} needs a required blank`);
      const firstOptional = t.fields.findIndex((fd) => !fd.required);
      assert.ok(firstOptional === -1 || t.fields.slice(firstOptional).every((fd) => !fd.required), `${t.id}: required blanks come first`);
      assert.ok(t.tags.length > 0, t.id);
      for (const key of [t.label, t.hint, ...t.fields.flatMap((fd) => [fd.label, fd.placeholder])]) assert.equal(typeof get(key), "string", `${t.id}: ${key}`);
    }
    assert.equal(FIELD_MAX_CHARS, 60);
  });

  it("has English and Hindi wording for every card, and Hindi really is Hindi", () => {
    for (const t of MEME_TEMPLATES) {
      for (const lang of ["en", "hi"] as const) assert.ok(hasWording(t.id, lang), `${t.id} ${lang}`);
      const english = strings(cards(shop)(t.id)).filter(Boolean);
      const devanagari = strings(cards(hindi)(t.id)).filter((s) => /[ऀ-ॿ]/.test(s));
      assert.ok(english.length > 0, t.id);
      // Cards that are only the owner's words (top and bottom, caption bar) have no fixed wording to translate.
      if (t.layout === "top-bottom" || t.layout === "caption-bar") continue;
      assert.ok(devanagari.length > 0, `${t.id} has Hindi wording`);
      assert.notDeepEqual(strings(cards(shop)(t.id)), strings(cards(hindi)(t.id)), t.id);
    }
  });

  it("puts only the owner's words and the profile's name into a card", () => {
    const c = composeMeme("be-like", { who: "Regulars", says: "the usual" }, shop);
    assert.deepEqual(c, { layout: "stack", lines: [{ role: "label", text: "Regulars be like:" }, { role: "big", text: "the usual" }], tag: "Sharma Sweets" });
    assert.equal(composeMeme("top-bottom", { top: "Wait for it" }, shop)?.layout, "top-bottom", "the bottom words are optional");
    assert.equal(composeMeme("pov", { situation: "  a   busy  day " }, { ...shop, name: "" })?.tag, "@sharmasweets");
  });

  it("will not draw a card until its required blanks are filled", () => {
    assert.equal(composeMeme("this-vs-that", { this: "A" }, shop), null);
    assert.deepEqual(missingMemeFields("this-vs-that", { this: "A" }), ["that"]);
    assert.equal(composeMeme("nope", { x: "y" }, shop), null);
  });
});

describe("matchMemes", () => {
  const first = (description: string, tags: string[] = [], industry?: string) => matchMemes({ description, tags }, industry)[0].id;

  it("returns every card, and the library order when nothing matches", () => {
    assert.deepEqual(matchMemes({ description: "", tags: [] }).map((t) => t.id), MEME_TEMPLATES.map((t) => t.id));
    assert.deepEqual(matchMemes(undefined).map((t) => t.id), MEME_TEMPLATES.map((t) => t.id));
    assert.deepEqual(matchMemes({ description: "zzz qqq", tags: [] }).map((t) => t.id), MEME_TEMPLATES.map((t) => t.id));
  });

  it("ranks by the words the owner typed, singular or plural", () => {
    assert.equal(first("Customers always ask for a discount"), "be-like");
    assert.equal(first("before and after of the new look"), "expectation-reality");
    assert.equal(first("", ["Morning", "routine"]), "me-at");
  });

  it("uses the profile industry too", () => {
    assert.equal(first("", [], "beauty"), "expectation-reality");
    assert.equal(first("", [], "healthcare-skin"), "expectation-reality");
    assert.notEqual(first(""), "expectation-reality");
  });
});

describe("Meme request", () => {
  const ok = { action: "preview", templateId: "pov", fields: { situation: "a busy day" } };

  it("fills in the portrait default and refuses unknown cards, sizes and too many pictures", () => {
    const parsed = memeBodySchema.parse(ok);
    assert.deepEqual([parsed.size, parsed.background, parsed.images], ["portrait", "gradient", []]);
    assert.equal(memeBodySchema.safeParse({ ...ok, templateId: "drake" }).success, false);
    assert.equal(memeBodySchema.safeParse({ ...ok, size: "huge" }).success, false);
    assert.equal(memeBodySchema.safeParse({ ...ok, images: ["a", "b", "c"] }).success, false);
    assert.equal(memeBodySchema.safeParse({ ...ok, action: "delete" }).success, false);
    assert.equal(memeBodySchema.safeParse({ ...ok, fields: { situation: "x".repeat(61) } }).success, false);
  });

  it("offers the three image-post sizes", () => {
    assert.deepEqual(MEME_SIZES, { square: { width: 1080, height: 1080 }, portrait: { width: 1080, height: 1350 }, story: { width: 1080, height: 1920 } });
  });
});
