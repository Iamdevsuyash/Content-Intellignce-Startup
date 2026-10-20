/** Cutting video parts: range, split, frame steps and filmstrip timing. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FRAME_SEC, formatTime, joinRoom, setJoin, setRange, splitPart, stepFrames, thumbCount, thumbTimes, videoSourceOf } from "../src/lib/editor/cut";
import { defaultPlan, noJoin } from "../src/lib/editor/default-plan";
import { EDITOR_MAX_SEC, editPlanSchema, planDuration, type EditPlan } from "../src/lib/editor/types";

const one = () => defaultPlan([{ assetId: "a", kind: "video", durationSec: 20 }]);
const withJoin = (): EditPlan => {
  const p = defaultPlan([{ assetId: "a", kind: "video", durationSec: 20 }, { assetId: "b", kind: "video", durationSec: 20 }]);
  return { ...p, segments: p.segments.map((s, i) => (i ? { ...s, transitionIn: { kind: "fade" as const, durationSec: 0.8 } } : s)) };
};
const valid = (p: EditPlan) => assert.ok(editPlanSchema.safeParse(p).success, "still a valid plan");

describe("setRange", () => {
  it("moves start and end and keeps the plan valid", () => {
    const p = setRange(one(), "p0", 4.123, 12.987);
    assert.deepEqual([p.segments[0].startSec, p.segments[0].endSec], [4.12, 12.99]);
    assert.equal(planDuration(p), 8.87);
    valid(p);
  });

  it("keeps both ends inside the video", () => {
    const p = setRange(one(), "p0", -5, 99);
    assert.deepEqual([p.segments[0].startSec, p.segments[0].endSec], [0, 20]);
  });

  it("keeps at least half a second, letting the end that was not dragged give way", () => {
    const base = setRange(one(), "p0", 5, 10);
    const dragStart = setRange(base, "p0", 9.9, 10);
    assert.deepEqual([dragStart.segments[0].startSec, dragStart.segments[0].endSec], [9.5, 10]);
    const dragEnd = setRange(base, "p0", 5, 5.1);
    assert.deepEqual([dragEnd.segments[0].startSec, dragEnd.segments[0].endSec], [5, 5.5]);
  });

  it("shortens a join that no longer fits its parts", () => {
    const p = setRange(withJoin(), "p1", 0, 1);
    assert.equal(p.segments[1].transitionIn?.durationSec, 0.5);
    valid(p);
  });

  it("ignores photos, unknown parts and bad numbers", () => {
    const photo = defaultPlan([{ assetId: "p", kind: "photo" }]);
    assert.equal(setRange(photo, "p0", 0, 1), photo);
    assert.equal(setRange(one(), "nope", 0, 1).segments[0].endSec, 20);
    assert.equal(setRange(one(), "p0", Number.NaN, 5).segments[0].endSec, 20);
  });

  it("refuses a change that would pass the length limit", () => {
    const long = defaultPlan([{ assetId: "a", kind: "video", durationSec: 40 }, { assetId: "b", kind: "video", durationSec: 40 }]);
    assert.equal(planDuration(long), EDITOR_MAX_SEC, "the second video is shortened to fit");
    assert.equal(setRange(long, "p1", 0, 30), long, "extending past the limit is refused");
    assert.equal(planDuration(setRange(long, "p1", 0, 10)), 49.6, "shortening is fine (the fade still overlaps)");
  });
});

describe("splitPart", () => {
  it("makes two parts that play the same footage, the second joined with a cut", () => {
    const p = splitPart(one(), "p0", 8);
    assert.deepEqual(p.segments.map((s) => [s.id, s.startSec, s.endSec]), [["p0", 0, 8], ["p2", 8, 20]]);
    assert.equal(p.segments[1].transitionIn, undefined);
    assert.equal(planDuration(p), 20);
    valid(p);
  });

  it("keeps the part's own join on the first piece and picks a fresh id", () => {
    const p = splitPart(withJoin(), "p1", 10);
    assert.deepEqual(p.segments.map((s) => s.id), ["p0", "p1", "p3"]);
    assert.equal(p.segments[1].transitionIn?.kind, "fade");
    assert.equal(p.segments[2].transitionIn, undefined);
    valid(p);
  });

  it("can be split again and again", () => {
    let p = one();
    for (const at of [5, 10, 15]) p = splitPart(p, p.segments.find((s) => s.startSec < at && s.endSec > at)!.id, at);
    assert.deepEqual(p.segments.map((s) => [s.startSec, s.endSec]), [[0, 5], [5, 10], [10, 15], [15, 20]]);
    assert.equal(new Set(p.segments.map((s) => s.id)).size, 4);
    valid(p);
  });

  it("refuses a split that leaves a sliver, a photo or a bad time", () => {
    const p = one();
    assert.equal(splitPart(p, "p0", 0.2), p);
    assert.equal(splitPart(p, "p0", 19.8), p);
    assert.equal(splitPart(p, "p0", Number.NaN), p);
    const photo = defaultPlan([{ assetId: "p", kind: "photo" }]);
    assert.equal(splitPart(photo, "p0", 1.5), photo);
  });
});

describe("filmstrip and time helpers", () => {
  it("finds the video a part plays from", () => {
    assert.equal(videoSourceOf(one(), "p0")?.durationSec, 20);
    assert.equal(videoSourceOf(one(), "x"), null);
  });

  it("steps by frames inside the video", () => {
    assert.equal(stepFrames(1, 1, 20), 1.03);
    assert.equal(stepFrames(1, -3, 20), 0.9);
    assert.equal(stepFrames(0, -1, 20), 0);
    assert.equal(stepFrames(20, 1, 20), 20);
    assert.equal(Math.round(1 / FRAME_SEC), 30);
  });

  it("takes thumbnails from the middle of equal slices", () => {
    assert.deepEqual(thumbTimes(10, 5), [1, 3, 5, 7, 9]);
    assert.deepEqual(thumbTimes(0, 5), []);
    assert.deepEqual(thumbTimes(10, 0), []);
  });

  it("sizes the strip for the screen", () => {
    assert.equal(thumbCount(100), 6);
    assert.equal(thumbCount(560), 10);
    assert.equal(thumbCount(5000), 24);
  });

  it("formats times for the selection bar", () => {
    assert.equal(formatTime(8.44), "0:08.4");
    assert.equal(formatTime(75.9), "1:15.9");
    assert.equal(formatTime(-1), "0:00.0");
    assert.equal(formatTime(3 + 3 + 3 + 4 - 1.8), "0:11.2", "a sum that lands just under a tenth still reads right");
    assert.equal(formatTime(59.96), "1:00.0");
  });
});

describe("transitions between parts", () => {
  /** A clip, a photo and a clip, joined with plain cuts so each test sets the join it checks. */
  const three = (): EditPlan => {
    const p = defaultPlan([{ assetId: "a", kind: "video", durationSec: 6 }, { assetId: "b", kind: "photo" }, { assetId: "c", kind: "video", durationSec: 8 }]);
    return { ...p, segments: p.segments.map(noJoin) };
  };

  it("sets a transition with a length that fits, and the video gets shorter by the overlap", () => {
    const p = setJoin(three(), "p1", "slide", 0.6);
    assert.deepEqual(p.segments[1].transitionIn, { kind: "slide", durationSec: 0.6 });
    assert.equal(planDuration(p), 6 + 3 + 8 - 0.6);
    valid(p);
  });

  it("uses the default length, clamps to the room there is, and to the minimum", () => {
    assert.equal(setJoin(three(), "p1", "fade").segments[1].transitionIn?.durationSec, 0.4);
    assert.equal(joinRoom(three(), "p1"), 1, "a 3 s photo after a 6 s clip leaves the full second");
    const short = setRange(three(), "p0", 0, 1);
    assert.equal(joinRoom(short, "p1"), 0.5);
    assert.equal(setJoin(short, "p1", "zoom", 0.9).segments[1].transitionIn?.durationSec, 0.5);
    assert.equal(setJoin(three(), "p1", "wipe", 0.05).segments[1].transitionIn?.durationSec, 0.2);
    valid(setJoin(short, "p1", "zoom", 0.9));
  });

  it("removes the transition when set back to a cut", () => {
    const p = setJoin(setJoin(three(), "p2", "whip", 0.3), "p2", "cut");
    assert.equal(p.segments[2].transitionIn, undefined);
    assert.equal(planDuration(p), 17);
  });

  it("refuses the first part and unknown parts; even the shortest parts (0.5 s) leave room for 0.25 s", () => {
    const p = three();
    assert.equal(setJoin(p, "p0", "fade"), p);
    assert.equal(setJoin(p, "nope", "fade"), p);
    assert.equal(joinRoom(p, "p0"), 0);
    let tiny = setRange(p, "p0", 0, 0.5);
    tiny = { ...tiny, segments: tiny.segments.map((s) => (s.id === "p1" ? { ...s, endSec: 0.5 } : s)) };
    assert.equal(joinRoom(tiny, "p1"), 0.25);
    assert.equal(setJoin(tiny, "p1", "fade").segments[1].transitionIn?.durationSec, 0.25);
  });
});

