/** Memes edited in place in the video: ready-made words, moving, dragging an end, changing the card. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultPlan } from "../src/lib/editor/default-plan";
import { MEME_TEMPLATES, missingMemeFields, starterFields } from "../src/lib/editor/meme-templates";
import { MEME_MAX_SEC, addMeme, moveMeme, resizeMeme, setCard, updateMeme } from "../src/lib/editor/overlays";
import { editPlanSchema, type EditPlan } from "../src/lib/editor/types";
import { en } from "../src/lib/i18n/messages/en";
import { hi } from "../src/lib/i18n/messages/hi";

/** A 12 s video with the hook on 0–3 s and the closing card on 9–12 s, and one meme on 4–6 s. */
const plan = (): EditPlan => {
  let p = defaultPlan([{ assetId: "v", kind: "video", durationSec: 12 }]);
  p = setCard(p, "hook", { templateId: "hook-text", fields: { line: "Hi" }, durationSec: 3 });
  p = setCard(p, "followup", { templateId: "followup-follow", fields: {}, durationSec: 3 });
  const added = addMeme(p, { templateId: "pov", fields: { situation: "a busy day" }, startSec: 4, durationSec: 2 });
  assert.ok(added.ok);
  return added.plan;
};
const meme = (p: EditPlan) => p.overlays.find((o) => o.id === "meme-1")!;
const span = (p: EditPlan) => [meme(p).startSec, meme(p).durationSec];
const valid = (p: EditPlan) => assert.ok(editPlanSchema.safeParse(p).success, "still a valid plan");

const lookup = (messages: unknown) => (key: string) => key.split(".").reduce<unknown>((at, k) => (at as Record<string, unknown> | undefined)?.[k], messages) as string | undefined;

describe("starterFields", () => {
  it("fills every blank of every card with ready-made words in English and Hindi, so a meme is complete when added", () => {
    for (const [name, messages] of [["en", en], ["hi", hi]] as const) {
      const words = lookup(messages);
      for (const tpl of MEME_TEMPLATES) {
        const fields = starterFields(tpl.id, (k) => words(k) ?? "");
        assert.deepEqual(missingMemeFields(tpl.id, fields), [], `${name} ${tpl.id}`);
        for (const fd of tpl.fields) assert.ok(words(fd.starter)?.trim(), `${name} has ${fd.starter}`);
      }
    }
  });

  it("keeps what the owner already typed under the same blank", () => {
    assert.deepEqual(starterFields("pov", () => "starter", { situation: "mine", other: "x" }), { situation: "mine" });
    assert.deepEqual(starterFields("pov", () => "starter", { situation: "  " }), { situation: "starter" });
    assert.deepEqual(starterFields("nope", () => "x"), {});
  });
});

describe("moveMeme", () => {
  it("moves a meme and keeps its length", () => {
    const p = moveMeme(plan(), "meme-1", 6.5);
    assert.deepEqual(span(p), [6.5, 2]);
    valid(p);
  });

  it("never covers the hook or the closing card: a taken spot moves it to the nearest free one", () => {
    assert.deepEqual(span(moveMeme(plan(), "meme-1", 1)), [3, 2]);
    assert.deepEqual(span(moveMeme(plan(), "meme-1", 8.5)), [7, 2]);
  });

  it("leaves the plan alone for an unknown id or no change", () => {
    const p = plan();
    assert.equal(moveMeme(p, "nope", 5), p);
    assert.equal(moveMeme(p, "meme-1", 4), p);
  });
});

describe("resizeMeme", () => {
  it("drags the end out, up to the next card", () => {
    assert.deepEqual(span(resizeMeme(plan(), "meme-1", "end", 7.5)), [4, 3.5]);
    assert.deepEqual(span(resizeMeme(plan(), "meme-1", "end", 11)), [4, 5], "stops where the closing card starts");
  });

  it("drags the start back, down to the end of the hook, and keeps the end where it was", () => {
    assert.deepEqual(span(resizeMeme(plan(), "meme-1", "start", 3.5)), [3.5, 2.5]);
    assert.deepEqual(span(resizeMeme(plan(), "meme-1", "start", 0)), [3, 3]);
  });

  it("keeps it at least half a second and at most the longest a meme stays", () => {
    assert.deepEqual(span(resizeMeme(plan(), "meme-1", "end", 4.1)), [4, 0.5]);
    assert.deepEqual(span(resizeMeme(plan(), "meme-1", "start", 9)), [5.5, 0.5]);
    let p = setCard(defaultPlan([{ assetId: "v", kind: "video", durationSec: 30 }]), "hook", { templateId: "hook-text", fields: { line: "Hi" }, durationSec: 1 });
    const added = addMeme(p, { templateId: "pov", fields: { situation: "x" }, startSec: 2, durationSec: 2 });
    assert.ok(added.ok);
    p = resizeMeme(added.plan, "meme-1", "end", 25);
    assert.equal(meme(p).durationSec, MEME_MAX_SEC);
    valid(p);
  });
});

describe("updateMeme", () => {
  it("changes the card and keeps where it sits; words and pictures that do not fit the new card are dropped", () => {
    const p = updateMeme(plan(), "meme-1", { templateId: "top-bottom", fields: { top: "Wait", situation: "old" }, images: ["a", "b"] });
    assert.deepEqual([meme(p).templateId, meme(p).fields, meme(p).images, ...span(p)], ["top-bottom", { top: "Wait" }, ["a"], 4, 2]);
    valid(p);
  });

  it("keeps an emptied blank out of the plan while the owner types, and refuses an unknown card", () => {
    const p = updateMeme(plan(), "meme-1", { fields: { situation: "  " } });
    assert.deepEqual(meme(p).fields, {});
    valid(p);
    assert.equal(updateMeme(plan(), "meme-1", { templateId: "drake" }).overlays.length, plan().overlays.length);
    assert.equal(meme(updateMeme(plan(), "meme-1", { templateId: "drake" })).templateId, "pov");
  });
});
