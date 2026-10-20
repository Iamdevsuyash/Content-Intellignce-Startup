/** The editor's starting plan and the small edits the first editing screen makes to it. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_JOIN, DEFAULT_PHOTO_SEC, defaultPlan, lengthOf, movePart, pruneUnusedSources, removePart, setPhotoLength } from "../src/lib/editor/default-plan";
import { EDITOR_MAX_SEC, PHOTO_MAX_SEC, editPlanSchema } from "../src/lib/editor/types";

const video = (id: string, durationSec: number) => ({ assetId: id, kind: "video" as const, durationSec });
const photo = (id: string) => ({ assetId: id, kind: "photo" as const });

describe("defaultPlan", () => {
  it("lays the files end to end, whole, with a photo for the default time, each change of file a short fade", () => {
    const plan = defaultPlan([video("a", 12.5), photo("b"), video("c", 4)], { description: "Opening day", tags: ["Shop"] });
    assert.deepEqual(plan.segments.map((s) => [s.sourceId, s.startSec, s.endSec]), [["s0", 0, 12.5], ["s1", 0, DEFAULT_PHOTO_SEC], ["s2", 0, 4]]);
    assert.deepEqual(plan.segments.map((s) => s.transitionIn), [undefined, DEFAULT_JOIN, DEFAULT_JOIN]);
    assert.equal(lengthOf(plan), 12.5 + 3 + 4 - 2 * DEFAULT_JOIN.durationSec);
    assert.deepEqual(plan.context, { description: "Opening day", tags: ["shop"] });
    assert.ok(editPlanSchema.safeParse(plan).success);
  });

  it("shortens the last part and drops the rest when the files run past the limit, counting the fade", () => {
    const plan = defaultPlan([video("a", 40), video("b", 40), photo("c")]);
    assert.equal(lengthOf(plan), EDITOR_MAX_SEC);
    assert.deepEqual(plan.segments.map((s) => s.endSec), [40, 20.4], "the fade overlaps 0.4 s, so the second part keeps 0.4 s more");
    assert.equal(plan.sources.length, 2);
    assert.ok(editPlanSchema.safeParse(plan).success);
  });

  it("gives a part too short for the full fade a shorter one, and a single file none", () => {
    const short = defaultPlan([video("a", 0.6), video("b", 5)]);
    assert.deepEqual(short.segments[1].transitionIn, { kind: "fade", durationSec: 0.3 }, "half the shorter part");
    assert.ok(editPlanSchema.safeParse(short).success);
    assert.equal(defaultPlan([video("a", 5)]).segments[0].transitionIn, undefined);
  });

  it("caps a source longer than the limit and starts empty context", () => {
    const plan = defaultPlan([video("a", 200)]);
    assert.equal(plan.sources[0].kind === "video" && plan.sources[0].durationSec, EDITOR_MAX_SEC);
    assert.deepEqual(plan.context, { description: "", tags: [] });
  });
});

describe("plan edits", () => {
  const base = () => defaultPlan([video("a", 10), photo("b"), video("c", 5)]);

  it("sets a photo's time on screen within range and leaves videos alone", () => {
    const plan = base();
    const photoPart = plan.segments[1].id;
    assert.equal(setPhotoLength(plan, photoPart, 5.555).segments[1].endSec, 5.56);
    assert.equal(setPhotoLength(plan, photoPart, 99).segments[1].endSec, PHOTO_MAX_SEC);
    assert.equal(setPhotoLength(plan, photoPart, 0).segments[1].endSec, 0.5);
    assert.equal(setPhotoLength(plan, plan.segments[0].id, 2).segments[0].endSec, 10);
  });

  it("moves a part and clears the joins around the move, never going out of range", () => {
    const joined = { ...base(), segments: base().segments.map((s, i) => (i ? { ...s, transitionIn: { kind: "fade" as const, durationSec: 0.4 } } : s)) };
    const moved = movePart(joined, joined.segments[2].id, -1);
    assert.deepEqual(moved.segments.map((s) => s.id), ["p0", "p2", "p1"]);
    assert.ok(moved.segments.every((s) => !s.transitionIn));
    assert.equal(movePart(joined, "p0", -1), joined);
    assert.equal(movePart(joined, "p2", 1), joined);
    assert.ok(editPlanSchema.safeParse(moved).success);
  });

  it("keeps joins that the move did not touch", () => {
    const four = defaultPlan([video("a", 10), video("b", 10), video("c", 10), video("d", 10)]);
    const joined = { ...four, segments: four.segments.map((s, i) => (i ? { ...s, transitionIn: { kind: "slide" as const, durationSec: 0.4 } } : s)) };
    const moved = movePart(joined, "p0", 1);
    assert.deepEqual(moved.segments.map((s) => s.id), ["p1", "p0", "p2", "p3"]);
    assert.ok(!moved.segments[1].transitionIn && !moved.segments[2].transitionIn);
    assert.ok(moved.segments[3].transitionIn, "the join after the moved pair is kept");
  });

  it("removes a part, clears the next part's join and drops sources nothing uses", () => {
    const joined = { ...base(), segments: base().segments.map((s, i) => (i ? { ...s, transitionIn: { kind: "wipe" as const, durationSec: 0.4 } } : s)) };
    const without = removePart(joined, "p1");
    assert.deepEqual(without.segments.map((s) => s.id), ["p0", "p2"]);
    assert.ok(!without.segments[1].transitionIn);
    assert.deepEqual(without.sources.map((s) => s.id), ["s0", "s2"]);
    assert.equal(removePart(joined, "nope"), joined);
  });

  it("prunes sources only when no part uses them", () => {
    const plan = base();
    const pruned = pruneUnusedSources({ ...plan, segments: plan.segments.slice(0, 1) });
    assert.deepEqual(pruned.sources.map((s) => s.id), ["s0"]);
  });
});
