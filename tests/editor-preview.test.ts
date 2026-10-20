/** The live preview's clock: where parts and overlays sit on the finished video, as the renderer places them. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultPlan, noJoin } from "../src/lib/editor/default-plan";
import { setCard } from "../src/lib/editor/overlays";
import { PHOTO_ZOOM, frameAt, overlaysAt, partIndexAt, partSpans, showTimeOf } from "../src/lib/editor/preview";
import { planDuration, type EditPlan } from "../src/lib/editor/types";
import { MOTION_ZOOM } from "../src/lib/video/ffmpeg";

/** A 10 s video cut to 2–8 s, a 3 s photo joined with a 0.5 s fade, then a 4 s video with a cut. */
const plan = (): EditPlan => {
  const p = defaultPlan([
    { assetId: "a", kind: "video", durationSec: 10 },
    { assetId: "b", kind: "photo" },
    { assetId: "c", kind: "video", durationSec: 4 },
  ]);
  const segments = p.segments.map((s, i) => (i === 0 ? { ...s, startSec: 2, endSec: 8 } : i === 1 ? { ...s, transitionIn: { kind: "fade" as const, durationSec: 0.5 } } : noJoin(s)));
  return { ...p, segments };
};

describe("partSpans", () => {
  it("places each part where the render does: a fade overlaps the part before it, a cut follows it", () => {
    const spans = partSpans(plan());
    assert.deepEqual(
      spans.map((s) => [s.kind, s.startSec, s.endSec, s.fromSec, s.inSec, s.transition]),
      [
        ["video", 0, 6, 2, 0, null],
        ["photo", 5.5, 8.5, 0, 0.5, "fade"],
        ["video", 8.5, 12.5, 0, 0, null],
      ],
    );
  });

  it("ends exactly when the finished video does", () => {
    const p = plan();
    assert.equal(partSpans(p).at(-1)!.endSec, planDuration(p));
  });

  it("treats a join set to cut as no overlap", () => {
    const p = plan();
    p.segments[1] = { ...p.segments[1], transitionIn: { kind: "cut", durationSec: 0.4 } };
    const spans = partSpans(p);
    assert.equal(spans[1].startSec, 6);
    assert.equal(spans[1].transition, null);
  });
});

describe("frameAt", () => {
  const spans = partSpans(plan());

  it("shows the right second of the source video", () => {
    const f = frameAt(spans, 1.25)!;
    assert.equal(f.main.span.index, 0);
    assert.equal(f.main.atSec, 3.25);
    assert.equal(f.leaving, null);
    assert.equal(f.transition, null);
  });

  it("during a fade shows the incoming part on top and the outgoing part's tail underneath", () => {
    const f = frameAt(spans, 5.75)!;
    assert.equal(f.main.span.index, 1);
    assert.equal(f.leaving?.span.index, 0);
    assert.equal(f.leaving?.atSec, 7.75);
    assert.deepEqual(f.transition, { kind: "fade", progress: 0.5 });
  });

  it("gives a photo its progress, which drives the slow zoom", () => {
    assert.equal(frameAt(spans, 7)!.main.progress, 0.5);
  });

  it("holds the last frame past the end and clamps before the start", () => {
    const f = frameAt(spans, 99)!;
    assert.equal(f.main.span.index, 2);
    assert.ok(f.main.atSec > 3.99 && f.main.atSec <= 4);
    assert.equal(frameAt(spans, -3)!.main.atSec, 2);
  });

  it("returns null with no parts", () => {
    assert.equal(frameAt([], 1), null);
    assert.equal(partIndexAt([], 1), -1);
  });

  it("names the part on top", () => {
    assert.deepEqual([0, 5.6, 8.49, 8.5].map((t) => partIndexAt(spans, t)), [0, 1, 1, 2]);
  });
});

describe("overlaysAt", () => {
  it("lists the cards on screen at a moment", () => {
    let p = setCard(plan(), "hook", { templateId: "hook-text", fields: { line: "Fresh today" }, durationSec: 3 });
    p = setCard(p, "followup", { templateId: "followup-follow", fields: {}, durationSec: 3 });
    assert.deepEqual(overlaysAt(p.overlays, 1).map((o) => o.kind), ["hook"]);
    assert.deepEqual(overlaysAt(p.overlays, 6).map((o) => o.kind), []);
    assert.deepEqual(overlaysAt(p.overlays, 11).map((o) => o.kind), ["followup"]);
    assert.equal(showTimeOf(p.overlays.find((o) => o.kind === "followup")!), 10);
  });
});

it("zooms photos as far as the renderer does", () => {
  assert.equal(PHOTO_ZOOM, MOTION_ZOOM);
});
