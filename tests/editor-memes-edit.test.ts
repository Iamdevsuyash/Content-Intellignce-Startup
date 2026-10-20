/** Memes edited in place in the video: ready-made words, changing the card, the length, the place, and taking one out. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { setAllJoins } from "../src/lib/editor/cut";
import { defaultPlan } from "../src/lib/editor/default-plan";
import { insertMeme, memePartOf, memePartsOf, moveMemePart, removeMemePart, setMemeLength, updateMemePart } from "../src/lib/editor/meme-parts";
import { MEME_TEMPLATES, missingMemeFields, starterFields } from "../src/lib/editor/meme-templates";
import { EDITOR_MAX_SEC, MEME_PART_SEC, editPlanSchema, planDuration, type EditPlan } from "../src/lib/editor/types";
import { en } from "../src/lib/i18n/messages/en";
import { hi } from "../src/lib/i18n/messages/hi";

/** Two 6 s clips with a 2 s meme between them, all joined with the default fade: clip, meme, clip. */
const plan = (): EditPlan => {
  const two = defaultPlan([{ assetId: "a", kind: "video", durationSec: 6 }, { assetId: "b", kind: "video", durationSec: 6 }]);
  const added = insertMeme(two, { templateId: "pov", fields: { situation: "a busy day" } }, { kind: "gap", index: 1 }, 2);
  assert.ok(added.ok);
  return added.plan;
};
const memeId = (p: EditPlan) => memePartsOf(p)[0].segment.id;
const meme = (p: EditPlan) => memePartOf(p, memeId(p))!;
const order = (p: EditPlan) => p.segments.map((s) => p.sources.find((src) => src.id === s.sourceId)!.kind);
const joins = (p: EditPlan) => p.segments.map((s) => s.transitionIn?.kind ?? "cut");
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

describe("updateMemePart", () => {
  it("changes the card and keeps where it sits; words and pictures that do not fit the new card are dropped", () => {
    const before = plan();
    const p = updateMemePart(before, memeId(before), { templateId: "top-bottom", fields: { top: "Wait", situation: "old" }, images: ["a", "b"] });
    assert.deepEqual([meme(p).source.templateId, meme(p).source.fields, meme(p).source.images, meme(p).index], ["top-bottom", { top: "Wait" }, ["a"], 1]);
    assert.deepEqual(p.segments, before.segments, "the parts and their joins do not move");
    valid(p);
  });

  it("keeps an emptied blank out of the plan while the owner types, and refuses an unknown card or part", () => {
    const before = plan();
    const p = updateMemePart(before, memeId(before), { fields: { situation: "  " } });
    assert.deepEqual(meme(p).source.fields, {});
    valid(p);
    assert.equal(updateMemePart(before, memeId(before), { templateId: "drake" }), before);
    assert.equal(updateMemePart(before, "p0", { fields: { situation: "x" } }), before, "a video part is not a meme");
  });
});

describe("setMemeLength", () => {
  it("makes it longer or shorter, between 1 and 6 s, and the video with it", () => {
    const before = plan();
    const id = memeId(before);
    const longer = setMemeLength(before, id, 4);
    assert.equal(meme(longer).segment.endSec, 4);
    assert.equal(planDuration(longer), planDuration(before) + 2);
    assert.equal(meme(setMemeLength(before, id, 99)).segment.endSec, MEME_PART_SEC.max);
    assert.equal(meme(setMemeLength(before, id, 0.2)).segment.endSec, MEME_PART_SEC.min);
    assert.equal(setMemeLength(before, id, 2), before, "no change");
    assert.equal(setMemeLength(before, id, Number.NaN), before);
    valid(setMemeLength(before, id, 1));
  });

  it("shortens the transitions around a meme made very short, so they still fit", () => {
    const slow = setAllJoins(plan(), "fade", 1);
    const short = setMemeLength(slow, memeId(slow), 1);
    assert.ok(short.segments.every((s) => (s.transitionIn?.durationSec ?? 0) <= 0.5));
    valid(short);
  });

  it("refuses to make the video longer than the limit", () => {
    const long = defaultPlan([{ assetId: "a", kind: "video", durationSec: 29 }, { assetId: "b", kind: "video", durationSec: 29 }]);
    const added = insertMeme(long, { templateId: "pov", fields: { situation: "x" } }, { kind: "gap", index: 1 }, 1);
    assert.ok(added.ok);
    assert.equal(planDuration(added.plan), 58.2);
    assert.equal(setMemeLength(added.plan, added.segmentId, 6), added.plan, "6 s would make it 63.2 s");
    assert.equal(planDuration(setMemeLength(added.plan, added.segmentId, 2.5)), 59.7, "a little longer still fits");
    assert.ok(planDuration(setMemeLength(added.plan, added.segmentId, 2.5)) <= EDITOR_MAX_SEC);
  });
});

describe("moveMemePart", () => {
  it("moves a meme one gap earlier or later; the joins around both places take the video's style", () => {
    const three = defaultPlan(["a", "b", "c"].map((assetId) => ({ assetId, kind: "video" as const, durationSec: 5 })));
    const added = insertMeme(setAllJoins(three, "slide"), { templateId: "pov", fields: { situation: "x" } }, { kind: "gap", index: 1 });
    assert.ok(added.ok);
    const later = moveMemePart(added.plan, added.segmentId, 1);
    assert.deepEqual(order(later), ["video", "video", "meme", "video"]);
    assert.deepEqual(joins(later), ["cut", "slide", "slide", "slide"], "no join is left as a hard cut by the move");
    valid(later);
    const back = moveMemePart(later, added.segmentId, -1);
    assert.deepEqual(order(back), ["video", "meme", "video", "video"]);
    valid(back);
  });

  it("goes no further than the first or the last place", () => {
    const first = insertMeme(plan(), { templateId: "pov", fields: { situation: "x" } }, { kind: "gap", index: 0 });
    assert.ok(first.ok);
    assert.equal(moveMemePart(first.plan, first.segmentId, -1), first.plan);
    const p = plan();
    assert.equal(moveMemePart(p, "p0", 1), p, "only memes move this way");
  });
});

describe("removeMemePart", () => {
  it("takes the meme and its card out, and joins the clips either side again in the video's style", () => {
    const before = plan();
    const p = removeMemePart(before, memeId(before));
    assert.deepEqual(order(p), ["video", "video"]);
    assert.ok(!p.sources.some((s) => s.kind === "meme"), "its card is gone from the plan");
    assert.deepEqual(joins(p), ["cut", "fade"]);
    valid(p);
    assert.equal(removeMemePart(before, "nope"), before);
  });
});
