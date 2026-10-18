/** Editor hook and follow-up templates: the words, the required blanks, and where the cards sit on the video. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fitOverlays, maxCardSec, overlayOf, setCard } from "../src/lib/editor/overlays";
import { TEMPLATES, composeCard, displayHandle, missingFields, templateById, templatesOf, type CardBusiness } from "../src/lib/editor/templates";
import { editPlanSchema, planDuration, type EditPlan } from "../src/lib/editor/types";
import { en } from "../src/lib/i18n/messages/en";

const shop: CardBusiness = { name: "Sharma Sweets", handle: "sharmasweets", place: "Gokulpuri, Delhi", language: "en" };
const hindi: CardBusiness = { ...shop, language: "hi" };

function plan(over: Partial<EditPlan> = {}): EditPlan {
  return editPlanSchema.parse({
    version: 1,
    sources: [{ id: "v1", assetId: "a1", kind: "video", durationSec: 60 }],
    segments: [
      { id: "a", sourceId: "v1", startSec: 0, endSec: 10 },
      { id: "b", sourceId: "v1", startSec: 20, endSec: 30 },
    ],
    ...over,
  });
}

describe("Template catalog", () => {
  it("has the four local-retail hooks, a plain hook and three follow-ups", () => {
    assert.deepEqual(
      templatesOf("hook").map((t) => t.id),
      ["hook-text", "hook-stock-drop", "hook-sensory", "hook-local-alternative", "hook-secret-counter"],
    );
    assert.deepEqual(
      templatesOf("followup").map((t) => t.id),
      ["followup-follow", "followup-visit", "followup-offer"],
    );
  });

  it("gives every template unique ids, at most four blanks and English text for each label", () => {
    assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
    const get = (key: string) => key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
    for (const t of TEMPLATES) {
      assert.ok(t.fields.length <= 4, t.id);
      for (const key of [t.label, t.hint, ...t.fields.flatMap((f) => [f.label, f.placeholder])]) assert.equal(typeof get(key), "string", `${t.id}: ${key}`);
    }
  });
});

describe("composeCard", () => {
  it("writes the stock-drop hook from what the owner typed, and only that", () => {
    assert.deepEqual(composeCard("hook-stock-drop", { item: "Kesar jalebi", count: "12" }, shop), { headline: "Just in: Kesar jalebi", sub: "Only 12 left", tag: "Sharma Sweets" });
    assert.equal(composeCard("hook-stock-drop", { item: "Kesar jalebi" }, shop)?.sub, null, "no count typed, so no stock claim");
  });

  it("will not draw a card until its required blanks are filled", () => {
    assert.equal(composeCard("hook-stock-drop", {}, shop), null);
    assert.equal(composeCard("hook-stock-drop", { item: "   " }, shop), null);
    assert.deepEqual(missingFields("followup-offer", { until: "Sunday" }), ["offer"]);
    assert.deepEqual(missingFields("followup-follow", undefined), []);
    assert.equal(composeCard("nope", { item: "x" }, shop), null);
  });

  it("uses the profile for place, name and handle", () => {
    assert.equal(composeCard("hook-local-alternative", { item: "Fresh paneer" }, shop)?.sub, "Fresh paneer is right here in Gokulpuri, Delhi");
    assert.equal(composeCard("hook-local-alternative", { item: "Fresh paneer" }, { ...shop, place: "" })?.sub, "Fresh paneer is right here");
    assert.equal(composeCard("followup-follow", {}, shop)?.headline, "Follow @sharmasweets");
    assert.equal(composeCard("followup-follow", {}, { ...shop, handle: "" })?.headline, "Follow Sharma Sweets");
    assert.equal(composeCard("followup-visit", { line: "Open 9 to 9" }, shop)?.sub, "Gokulpuri, Delhi · Open 9 to 9");
    assert.deepEqual(composeCard("followup-offer", { offer: "Buy 2, get 1 free", until: "Sunday" }, shop), { headline: "Buy 2, get 1 free", sub: "Till Sunday", tag: "Sharma Sweets" });
  });

  it("covers the sensory and secret-counter hooks", () => {
    assert.deepEqual(composeCard("hook-sensory", { item: "Jalebi", detail: "hear that crunch" }, shop), { headline: "Wait for it…", sub: "Jalebi · hear that crunch", tag: "Sharma Sweets" });
    assert.equal(composeCard("hook-secret-counter", { item: "the hot batch" }, shop)?.sub, "Ask for the hot batch");
  });

  it("speaks Hindi when the brand does, keeping the owner's words as typed", () => {
    assert.equal(composeCard("hook-stock-drop", { item: "केसर जलेबी", count: "12" }, hindi)?.headline, "अभी आया: केसर जलेबी");
    assert.equal(composeCard("hook-stock-drop", { item: "केसर जलेबी", count: "12" }, hindi)?.sub, "सिर्फ़ 12 बचे हैं");
    assert.equal(composeCard("followup-follow", {}, hindi)?.headline, "@sharmasweets को फ़ॉलो करें");
  });

  it("tidies whitespace and the handle", () => {
    assert.equal(displayHandle("  @@sharma sweets "), "@sharmasweets");
    assert.equal(displayHandle("   "), "");
    assert.equal(composeCard("hook-text", { line: "  Stop   scrolling  " }, shop)?.headline, "Stop scrolling");
  });
});

describe("Placing cards on the video", () => {
  it("puts the hook at the start and the follow-up at the end", () => {
    let p = setCard(plan(), "hook", { templateId: "hook-stock-drop", fields: { item: "Jalebi", count: "12" } });
    p = setCard(p, "followup", { templateId: "followup-follow", fields: {} });
    const hook = overlayOf(p, "hook")!;
    const follow = overlayOf(p, "followup")!;
    assert.deepEqual([hook.startSec, hook.durationSec, hook.anchor], [0, 3, "start"]);
    assert.deepEqual([follow.startSec, follow.durationSec, follow.anchor], [17, 3, "end"]);
    assert.ok(editPlanSchema.safeParse(p).success, "the schema accepts the placed cards");
  });

  it("replaces a card of the same kind and removes it with null", () => {
    let p = setCard(plan(), "hook", { templateId: "hook-text", fields: { line: "One" } });
    p = setCard(p, "hook", { templateId: "hook-text", fields: { line: "Two" } });
    assert.equal(p.overlays.length, 1);
    assert.equal(overlayOf(p, "hook")?.fields?.line, "Two");
    assert.equal(setCard(p, "hook", null).overlays.length, 0);
  });

  it("keeps only the template's own blanks, and refuses a template of the wrong kind", () => {
    const p = setCard(plan(), "hook", { templateId: "hook-stock-drop", fields: { item: "Jalebi", count: " ", junk: "x" } });
    assert.deepEqual(overlayOf(p, "hook")?.fields, { item: "Jalebi" });
    const base = plan();
    assert.equal(setCard(base, "hook", { templateId: "followup-follow", fields: {} }), base);
    assert.equal(setCard(base, "hook", { templateId: "missing", fields: {} }), base);
  });

  it("re-places cards when a cut changes the length, so the plan stays valid", () => {
    let p = setCard(plan(), "followup", { templateId: "followup-follow", fields: {} });
    p = setCard(p, "hook", { templateId: "hook-text", fields: { line: "Hi" } });
    const shorter = { ...p, segments: [{ ...p.segments[0], endSec: 4 }, { ...p.segments[1], endSec: 22 }] };
    assert.equal(planDuration(shorter), 6);
    assert.equal(editPlanSchema.safeParse(shorter).success, false, "stale times run past the end");
    const fitted = fitOverlays(shorter);
    assert.ok(editPlanSchema.safeParse(fitted).success);
    assert.deepEqual([overlayOf(fitted, "followup")!.startSec, overlayOf(fitted, "followup")!.durationSec], [3, 3]);
    assert.equal(overlayOf(fitted, "hook")!.startSec, 0);
  });

  it("shortens a card that is longer than a very short video", () => {
    const tiny = plan({ segments: [{ id: "a", sourceId: "v1", startSec: 0, endSec: 1 }] });
    const p = fitOverlays(setCard(tiny, "hook", { templateId: "hook-text", fields: { line: "Hi" } }));
    assert.equal(overlayOf(p, "hook")!.durationSec, 1);
    assert.ok(editPlanSchema.safeParse(p).success);
    assert.equal(maxCardSec(tiny), 1);
  });

  it("returns the same plan when nothing needs to move", () => {
    const p = setCard(plan(), "hook", { templateId: "hook-text", fields: { line: "Hi" } });
    assert.equal(fitOverlays(p), p);
    const none = plan();
    assert.equal(fitOverlays(none), none);
  });

  it("rejects too many or too long blanks in the schema", () => {
    const over = (fields: Record<string, string>) => editPlanSchema.safeParse({ ...plan(), overlays: [{ id: "h", kind: "hook", templateId: "hook-text", startSec: 0, durationSec: 3, fields }] });
    assert.ok(over({ line: "ok" }).success);
    assert.equal(over({ line: "x".repeat(61) }).success, false);
    assert.equal(over({ a: "1", b: "2", c: "3", d: "4", e: "5" }).success, false);
  });

  it("knows every template it can place", () => {
    for (const t of TEMPLATES) assert.ok(templateById(t.id));
  });
});
