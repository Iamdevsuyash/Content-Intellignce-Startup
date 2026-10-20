/** Manual video editor seam: plan validation, duration maths and the plan → VideoTimeline conversion. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_CLIP_SEC } from "../src/lib/assets/video-upload";
import { describePlan, planToTimeline } from "../src/lib/editor/plan";
import { EDITOR_MAX_SEC, NEUTRAL_LOOK, PHOTO_MAX_SEC, editPlanSchema, planDuration, type EditPlan } from "../src/lib/editor/types";
import { timelineDuration, type TimelineImage } from "../src/lib/video/types";

const image: TimelineImage = { bytes: new Uint8Array([1]), mimeType: "image/png", width: 1080, height: 1920 };
const media = {
  v1: { storagePath: "w/video.mp4", still: image },
  p1: { storagePath: "w/photo.jpg", still: { ...image, mimeType: "image/jpeg" as const } },
};

function plan(over: Record<string, unknown> = {}) {
  return {
    version: 1,
    sources: [{ id: "v1", assetId: "asset-1", kind: "video", durationSec: 60 }],
    context: { description: "Our new dosa batter", tags: ["Food"] },
    segments: [
      { id: "a", sourceId: "v1", startSec: 0, endSec: 10 },
      { id: "b", sourceId: "v1", startSec: 20, endSec: 30, transitionIn: { kind: "fade", durationSec: 0.5 } },
    ],
    overlays: [{ id: "o1", kind: "hook", templateId: "hook-number", startSec: 0, durationSec: 3, text: "3 mistakes" }],
    ...over,
  };
}
const parse = (p: unknown) => editPlanSchema.safeParse(p);
const issues = (p: unknown) => {
  const r = parse(p);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("Length limit", () => {
  it("is the same minute the upload path allows, so every uploaded clip can be edited", () => {
    assert.equal(EDITOR_MAX_SEC, MAX_CLIP_SEC);
  });
});

describe("EditPlan validation", () => {
  it("accepts a valid plan and normalises context", () => {
    const r = parse(plan());
    assert.ok(r.success);
    assert.deepEqual(r.data.context.tags, ["food"]);
  });

  it("defaults context, overlays, look and transition length", () => {
    const p = plan({ context: undefined, overlays: undefined, segments: [{ id: "a", sourceId: "v1", startSec: 0, endSec: 5 }, { id: "b", sourceId: "v1", startSec: 6, endSec: 12, transitionIn: { kind: "slide" } }] });
    const r = parse(p);
    assert.ok(r.success);
    assert.deepEqual(r.data.overlays, []);
    assert.deepEqual(r.data.look, NEUTRAL_LOOK);
    assert.equal(r.data.segments[1].transitionIn?.durationSec, 0.4);
  });

  it("rejects a source video longer than the limit and accepts exactly the limit", () => {
    const long = plan({ sources: [{ id: "v1", assetId: "a", kind: "video", durationSec: EDITOR_MAX_SEC + 1 }] });
    assert.ok(issues(long).some((m) => m.includes(`${EDITOR_MAX_SEC} seconds`)));
    const exact = plan({ sources: [{ id: "v1", assetId: "a", kind: "video", durationSec: EDITOR_MAX_SEC }], segments: [{ id: "a", sourceId: "v1", startSec: 0, endSec: EDITOR_MAX_SEC }], overlays: [] });
    assert.ok(parse(exact).success);
  });

  it("rejects ranges that are too short, past the end, backwards or from an unknown source", () => {
    assert.ok(issues(plan({ segments: [{ id: "a", sourceId: "v1", startSec: 1, endSec: 1.2 }] })).some((m) => m.includes("at least")));
    assert.ok(issues(plan({ segments: [{ id: "a", sourceId: "v1", startSec: 50, endSec: 61 }] })).some((m) => m.includes("after the video")));
    assert.ok(issues(plan({ segments: [{ id: "a", sourceId: "v1", startSec: 10, endSec: 5 }] })).length > 0);
    assert.ok(issues(plan({ segments: [{ id: "a", sourceId: "zzz", startSec: 0, endSec: 5 }] })).some((m) => m.includes("not in the plan")));
  });

  it("rejects a transition on the first part, or longer than its neighbours", () => {
    assert.ok(issues(plan({ segments: [{ id: "a", sourceId: "v1", startSec: 0, endSec: 5, transitionIn: { kind: "fade", durationSec: 0.4 } }] })).some((m) => m.includes("nothing before")));
    const tooLong = plan({ segments: [{ id: "a", sourceId: "v1", startSec: 0, endSec: 0.9 }, { id: "b", sourceId: "v1", startSec: 5, endSec: 9, transitionIn: { kind: "fade", durationSec: 1 } }], overlays: [] });
    assert.ok(issues(tooLong).some((m) => m.includes("longer than the parts")));
  });

  it("does not apply the length limit to a cut", () => {
    const p = plan({ segments: [{ id: "a", sourceId: "v1", startSec: 0, endSec: 0.6 }, { id: "b", sourceId: "v1", startSec: 5, endSec: 9, transitionIn: { kind: "cut" } }], overlays: [] });
    assert.ok(parse(p).success);
  });

  it("rejects duplicate ids and out-of-range overlays", () => {
    assert.ok(issues(plan({ segments: [{ id: "a", sourceId: "v1", startSec: 0, endSec: 5 }, { id: "a", sourceId: "v1", startSec: 6, endSec: 9 }], overlays: [] })).some((m) => m.includes("unique")));
    assert.ok(issues(plan({ sources: [{ id: "v1", assetId: "a", kind: "video", durationSec: 60 }, { id: "v1", assetId: "b", kind: "video", durationSec: 60 }] })).some((m) => m.includes("Source ids")));
    assert.ok(issues(plan({ overlays: [{ id: "o", kind: "hook", templateId: "x", startSec: 19, durationSec: 3 }] })).some((m) => m.includes("past the end")));
    assert.ok(issues(plan({ overlays: [{ id: "o", kind: "meme", templateId: "pov", startSec: 0, durationSec: 3 }] })).length > 0, "a meme is a part, not an overlay");
    assert.ok(issues(plan({ overlays: [{ id: "o", kind: "banner", templateId: "x", startSec: 0, durationSec: 3 }] })).length > 0);
  });

  it("rejects a finished video over the limit even when each part is fine", () => {
    const segments = Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, sourceId: "v1", startSec: 0, endSec: 20 }));
    assert.ok(issues(plan({ segments, overlays: [] })).some((m) => m.includes(`at most ${EDITOR_MAX_SEC}`)));
  });

  it("validates photo parts: start at 0, limited time on screen, no video-length check", () => {
    const sources = [{ id: "v1", assetId: "a", kind: "video", durationSec: 60 }, { id: "p1", assetId: "b", kind: "photo" }];
    const ok = plan({ sources, segments: [{ id: "a", sourceId: "p1", startSec: 0, endSec: 3 }, { id: "b", sourceId: "v1", startSec: 0, endSec: 5 }], overlays: [] });
    assert.ok(parse(ok).success);
    const late = plan({ sources, segments: [{ id: "a", sourceId: "p1", startSec: 1, endSec: 3 }], overlays: [] });
    assert.ok(issues(late).some((m) => m.includes("starts at 0")));
    const tooLong = plan({ sources, segments: [{ id: "a", sourceId: "p1", startSec: 0, endSec: PHOTO_MAX_SEC + 1 }], overlays: [] });
    assert.ok(issues(tooLong).some((m) => m.includes("at most 8")));
  });

  it("keeps lighting sliders between -1 and 1", () => {
    const ok = parse(plan({ look: { brightness: 0.2, warmth: -0.5 } }));
    assert.ok(ok.success);
    assert.deepEqual(ok.data.look, { brightness: 0.2, contrast: 0, saturation: 0, warmth: -0.5 });
    assert.ok(issues(plan({ look: { brightness: 1.5 } })).length > 0);
  });
});

describe("plan duration", () => {
  it("adds kept ranges and subtracts each transition overlap", () => {
    assert.equal(planDuration(plan() as unknown as EditPlan), 19.5);
    assert.deepEqual(describePlan(editPlanSchema.parse(plan())), { durationSec: 19.5, parts: 2, transitions: 1 });
  });
});

describe("planToTimeline", () => {
  const build = (p: unknown, skip = false) =>
    planToTimeline({ plan: editPlanSchema.parse(p), media, renderOverlay: (o) => (skip ? null : { ...image, bytes: new Uint8Array([o.text?.length ?? 0]) }) });

  it("makes one clip scene per part, trimmed to its start, with the right length", () => {
    const t = build(plan());
    assert.equal(t.scenes.length, 2);
    assert.equal(t.scenes[1].clip?.trimStartSec, 20);
    assert.equal(t.scenes[0].clip?.storagePath, "w/video.mp4");
    assert.equal(t.scenes[0].transitionIn, null);
    assert.deepEqual(t.scenes[1].transitionIn, { kind: "fade", durationSec: 0.5 });
    assert.equal(timelineDuration(t), planDuration(plan() as unknown as EditPlan));
  });

  it("shows a photo as a still with a slow zoom and no clip", () => {
    const sources = [{ id: "v1", assetId: "a", kind: "video", durationSec: 60 }, { id: "p1", assetId: "b", kind: "photo" }];
    const t = build(plan({ sources, segments: [{ id: "a", sourceId: "v1", startSec: 2, endSec: 6 }, { id: "b", sourceId: "p1", startSec: 0, endSec: 3 }], overlays: [] }));
    assert.equal(t.scenes[0].clip?.trimStartSec, 2);
    assert.equal(t.scenes[1].clip, null);
    assert.equal(t.scenes[1].motion, "zoom-in");
    assert.equal(t.scenes[1].background.mimeType, "image/jpeg");
    assert.equal(t.scenes[1].durationSec, 3);
  });

  it("has no overlap when every join is a cut, and the length is the sum of the parts", () => {
    const p = plan({ segments: [{ id: "a", sourceId: "v1", startSec: 0, endSec: 4 }, { id: "b", sourceId: "v1", startSec: 9, endSec: 13, transitionIn: { kind: "cut" } }], overlays: [] });
    assert.equal(timelineDuration(build(p)), 8);
  });

  it("keeps each join's own kind and length, so mixed cuts and transitions match the plan's length", () => {
    const segments = [
      { id: "a", sourceId: "v1", startSec: 0, endSec: 5 },
      { id: "b", sourceId: "v1", startSec: 10, endSec: 15, transitionIn: { kind: "slide", durationSec: 0.6 } },
      { id: "c", sourceId: "v1", startSec: 20, endSec: 25, transitionIn: { kind: "cut" } },
      { id: "d", sourceId: "v1", startSec: 30, endSec: 35, transitionIn: { kind: "whip", durationSec: 0.3 } },
    ];
    const t = build(plan({ segments, overlays: [] }));
    assert.deepEqual(t.scenes.map((s) => s.transitionIn?.kind ?? null), [null, "slide", "cut", "whip"]);
    assert.equal(timelineDuration(t), 19.1);
    assert.equal(timelineDuration(t), planDuration(editPlanSchema.parse(plan({ segments, overlays: [] }))));
  });

  it("carries the lighting look only when something is changed", () => {
    assert.equal(build(plan()).look, null);
    assert.deepEqual(build(plan({ look: { brightness: 0.3, warmth: -0.2 } })).look, { brightness: 0.3, contrast: 0, saturation: 0, warmth: -0.2 });
  });

  it("places overlays as layers on the output timeline and skips unknown templates", () => {
    assert.deepEqual(build(plan()).layers?.map((l) => [l.id, l.startSec, l.durationSec]), [["o1", 0, 3]]);
    assert.deepEqual(build(plan(), true).layers, []);
  });

  it("fails clearly when a source has no media", () => {
    assert.throws(() => planToTimeline({ plan: editPlanSchema.parse(plan()), media: {}, renderOverlay: () => null }), /No media for source "v1"/);
  });

  it("is a 9:16 30 fps timeline", () => {
    const t = build(plan());
    assert.deepEqual([t.width, t.height, t.fps], [1080, 1920, 30]);
  });
});
