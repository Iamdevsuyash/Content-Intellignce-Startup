/** The Create Post screen's view logic: the idea chips, the progress bar and the placeholder-background note. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createT } from "../src/lib/i18n";
import { currentStageOf, ideaChips, placeholderNote, progressPercent, topicSuggestions } from "../src/components/generator/post/model";
import { GENERATION_STAGES, type ContentGeneration, type GenerationStage, type StageRecord, type StageStatus } from "../src/lib/types";

const rec = (status: StageStatus, output?: unknown, extra: Partial<StageRecord> = {}): StageRecord => ({ status, output, costUsd: 0, latencyMs: 0, attempts: 1, ...extra });

/** Stages in order up to `upTo`: finished, then `next` running (or nothing running when `next` is false). */
function stagesUpTo(upTo: number, next = true): ContentGeneration["stages"] {
  return Object.fromEntries(GENERATION_STAGES.slice(0, upTo + (next ? 1 : 0)).map((s, i) => [s, rec(i < upTo ? "completed" : "running")])) as ContentGeneration["stages"];
}

const generation = (over: Partial<ContentGeneration> = {}): ContentGeneration => ({
  id: "g1",
  workspaceId: "w1",
  createdById: null,
  parentId: null,
  version: 1,
  format: "image_post",
  input: { topic: "Free check-up camp", platform: "instagram" },
  status: "running",
  currentStage: null,
  stages: {},
  outputAssetId: null,
  error: null,
  costUsd: 0,
  createdAt: "2026-10-14T10:00:00.000Z",
  updatedAt: "2026-10-14T10:00:00.000Z",
  completedAt: null,
  ...over,
});

const scene = (extra: object = {}) => ({
  sceneId: "s1",
  source: "generated",
  assetId: null,
  storagePath: null,
  mimeType: null,
  width: 1080,
  height: 1350,
  provider: null,
  model: null,
  mock: true,
  costUsd: 0,
  attempts: 1,
  ...extra,
});

describe("Idea chips", () => {
  const postTypes = [
    { id: "tip", label: "Useful tip", starter: "A useful tip about ", hint: "Helpful advice." },
    { id: "offer", label: "Offer", starter: "Offer: ", hint: "A deal." },
    { id: "notice", label: "Notice", starter: "Notice: ", hint: "Timings." },
  ];

  it("puts what is timely first, then the business's own ideas, then the kinds of post", () => {
    const chips = ideaChips({ seasonal: ["Monsoon skin care"], suggestions: ["Teeth whitening"], postTypes });
    assert.deepEqual(
      chips.map((c) => c.label),
      ["Monsoon skin care", "Teeth whitening", "Useful tip", "Offer", "Notice"],
    );
  });

  it("separates a topic that is ready to create from a starter the owner completes", () => {
    const [topic, starter] = ideaChips({ seasonal: [], suggestions: ["Teeth whitening"], postTypes });
    assert.equal(topic.kind, "topic");
    assert.equal(topic.fill, "Teeth whitening");
    assert.equal(starter.kind, "starter");
    assert.equal(starter.fill, "A useful tip about ", "the trailing space is kept so typing carries on from it");
    assert.equal(starter.hint, "Helpful advice.");
  });

  it("never grows into a wall of chips", () => {
    const many = Array.from({ length: 10 }, (_, i) => `Topic ${i}`);
    const chips = ideaChips({ seasonal: many, suggestions: many.map((m) => `Idea ${m}`), postTypes });
    assert.equal(chips.length, 6);
    assert.equal(chips.filter((c) => c.id.startsWith("season:")).length, 2, "at most two timely ideas");
    assert.equal(chips.filter((c) => c.id.startsWith("idea:")).length, 2, "at most two of the business's own");
    assert.equal(ideaChips({ seasonal: many, suggestions: many, postTypes, limit: 3 }).length, 3);
  });

  it("drops duplicates (ignoring case) and empty ideas", () => {
    const chips = ideaChips({ seasonal: ["Offer: ", "   "], suggestions: ["teeth whitening", "Teeth Whitening"], postTypes });
    assert.deepEqual(
      chips.map((c) => c.label),
      ["Offer: ", "teeth whitening", "Useful tip", "Notice"],
      "the blank idea, the second spelling of teeth whitening and the Offer starter that repeats a timely idea are all dropped",
    );
  });

  it("still offers the kinds of post to a business with no services or season yet", () => {
    assert.deepEqual(
      ideaChips({ seasonal: [], suggestions: [], postTypes }).map((c) => c.label),
      ["Useful tip", "Offer", "Notice"],
    );
    assert.deepEqual(ideaChips({ seasonal: [], suggestions: [], postTypes: [] }), []);
  });
});

describe("Topic suggestions", () => {
  const brand = { services: ["Implants", "Braces", "Whitening", "Root canal"], usp: "Painless dentistry" };

  it("uses the business's services, its edge in the interface language, then recent topics", () => {
    assert.deepEqual(topicSuggestions(brand, ["Diwali offer"], 5, "हम दूसरों से अलग कैसे हैं"), ["Implants", "Braces", "Whitening", "हम दूसरों से अलग कैसे हैं", "Diwali offer"]);
  });

  it("leaves out the edge when the profile has none, and trims to the limit", () => {
    assert.deepEqual(topicSuggestions({ ...brand, usp: " " }, ["Diwali offer"], 3), ["Implants", "Braces", "Whitening"]);
    assert.ok(!topicSuggestions({ ...brand, usp: " " }, []).includes("What makes us different"));
  });
});

describe("Progress", () => {
  it("starts with a sliver so the bar is never empty", () => {
    assert.equal(progressPercent({ status: "queued", stages: {} }), 4);
    assert.equal(progressPercent({ status: "running", stages: stagesUpTo(0) }), 8, "the first stage running counts half a step");
  });

  it("moves forward as stages finish and counts the running one as half", () => {
    const at = (done: number) => progressPercent({ status: "running", stages: stagesUpTo(done) });
    assert.equal(at(1), 25);
    assert.equal(at(3), 58);
    assert.ok(at(1) < at(2) && at(2) < at(3) && at(3) < at(4));
  });

  it("counts a skipped stage as done, and never claims to be finished", () => {
    const stages: ContentGeneration["stages"] = { ...stagesUpTo(3), image_generation: rec("skipped"), composition: rec("running") };
    assert.equal(progressPercent({ status: "running", stages }), 75, "script, storyboard, photo and the skipped picture: 4 of 6 done, composition running");
    const nearlyDone = Object.fromEntries(GENERATION_STAGES.map((s) => [s, rec("completed")])) as ContentGeneration["stages"];
    assert.equal(progressPercent({ status: "running", stages: nearlyDone }), 95);
  });

  it("starts high when only the last stages are redone", () => {
    const redo: ContentGeneration["stages"] = { ...stagesUpTo(4, false), composition: rec("running") };
    assert.equal(progressPercent({ status: "running", stages: redo }), 75);
  });
});

describe("Current stage", () => {
  it("is the one running, else the first not finished, else the last", () => {
    assert.equal(currentStageOf({ stages: stagesUpTo(2) }), "asset_selection");
    // Between two stages nothing is marked running yet.
    assert.equal(currentStageOf({ stages: stagesUpTo(2, false) }), "asset_selection");
    assert.equal(currentStageOf({ stages: {} }), "script");
    const all = Object.fromEntries(GENERATION_STAGES.map((s) => [s, rec("completed")])) as ContentGeneration["stages"];
    assert.equal(currentStageOf({ stages: all }), "quality_check" satisfies GenerationStage);
  });
});

describe("Placeholder background note", () => {
  const t = createT("en");
  const withScenes = (scenes: object[], format: ContentGeneration["format"] = "image_post") =>
    generation({ format, status: "completed", stages: { image_generation: rec("completed", { scenes }) } });

  it("says nothing when every picture is real", () => {
    assert.equal(placeholderNote(generation(), t), null);
    assert.equal(placeholderNote(withScenes([scene({ mock: false })]), t), null);
    assert.equal(placeholderNote(withScenes([scene({ source: "asset", assetId: "a1", mock: false })]), t), null);
  });

  it("suggests the business's own photos when AI pictures are simply switched off", () => {
    const note = placeholderNote(withScenes([scene()]), t)!;
    assert.equal(note.suggestPhotos, true);
    assert.match(note.text, /simple background/);
    assert.match(note.text, /photo of your own/);
  });

  it("tells a real provider failure apart: a retry helps, not photos", () => {
    const note = placeholderNote(withScenes([scene({ fallbackReason: "timeout" })]), t)!;
    assert.equal(note.suggestPhotos, false);
    assert.match(note.text, /didn't answer/);
    assert.match(note.text, /different picture/);
  });

  it("words posts and videos differently, in both languages", () => {
    const post = placeholderNote(withScenes([scene()]), t)!.text;
    const video = placeholderNote(withScenes([scene(), scene({ sceneId: "s2" })], "video"), t)!.text;
    assert.notEqual(post, video);
    assert.match(video, /scenes/);
    const hindi = placeholderNote(withScenes([scene()]), createT("hi"))!.text;
    assert.notEqual(hindi, post);
    assert.match(hindi, /[ऀ-ॿ]/);
  });
});
