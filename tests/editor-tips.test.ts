/** Rule-based tips: each rule fires just past its threshold and not at it, ordering, odd plans, and saved text. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultPlan } from "../src/lib/editor/default-plan";
import { insertMeme } from "../src/lib/editor/meme-parts";
import { setCard } from "../src/lib/editor/overlays";
import { BUSY_MEMES_SHARE, LATE_HOOK_SEC, LONG_PHOTO_SEC, LONG_SHOT_SEC, LONG_VIDEO_SEC, SHORT_VIDEO_SEC, TIP_IDS, tipsFor, type TipId } from "../src/lib/editor/tips";
import { editPlanSchema, type EditPlan, type Overlay } from "../src/lib/editor/types";
import { en } from "../src/lib/i18n/messages/en";
import { hi } from "../src/lib/i18n/messages/hi";

const ids = (p: EditPlan) => tipsFor(p).map((t) => t.id);
const has = (p: EditPlan, id: TipId) => ids(p).includes(id);
const valid = (p: EditPlan) => assert.ok(editPlanSchema.safeParse(p).success, "a valid plan");

/** Two video parts of the given lengths with a hook and a closing card, so only the rule under test can fire. */
function clean(lengths: number[]): EditPlan {
  let plan = defaultPlan(lengths.map((d) => ({ assetId: `a${d}`, kind: "video" as const, durationSec: d })));
  plan = setCard(plan, "hook", { templateId: "hook-text", fields: { line: "Big sale" } });
  return setCard(plan, "followup", { templateId: "followup-visit", fields: {} });
}
const overlay = (o: Partial<Overlay> & Pick<Overlay, "id" | "kind">): Overlay => ({ templateId: "x", startSec: 0, durationSec: 2, ...o });
const withOverlays = (p: EditPlan, overlays: Overlay[]): EditPlan => ({ ...p, overlays });
const hookOf = (startSec: number) => overlay({ id: "hook", kind: "hook", startSec });
const closer = overlay({ id: "followup", kind: "followup", startSec: 5, durationSec: 2 });

describe("tipsFor rules", () => {
  const base = () => withOverlays(defaultPlan([{ assetId: "a", kind: "video", durationSec: 8 }]), [hookOf(0), closer]);

  it("says nothing about a plan that follows every rule", () => {
    assert.deepEqual(ids(base()), []);
  });

  it("no hook: fires without a hook card", () => {
    assert.ok(has(withOverlays(base(), [closer]), "noHook"));
    assert.ok(!has(base(), "noHook"));
  });

  it("late hook: fires after 2 s, not at 2 s", () => {
    assert.ok(!has(withOverlays(base(), [hookOf(LATE_HOOK_SEC), closer]), "lateHook"));
    const late = tipsFor(withOverlays(base(), [hookOf(2.5), closer])).find((t) => t.id === "lateHook");
    assert.deepEqual(late?.values, { sec: 2.5, max: LATE_HOOK_SEC });
  });

  it("long unchanged shot: fires past 8 s, not at 8 s, and names the part", () => {
    assert.ok(!has(withOverlays(defaultPlan([{ assetId: "a", kind: "video", durationSec: LONG_SHOT_SEC }]), [hookOf(0), closer]), "longShot"));
    const plan = withOverlays(defaultPlan([{ assetId: "a", kind: "video", durationSec: 5 }, { assetId: "b", kind: "video", durationSec: 8.5 }]), [hookOf(0), closer]);
    assert.deepEqual(tipsFor(plan).find((t) => t.id === "longShot")?.values, { n: 2, sec: 8.5, max: LONG_SHOT_SEC });
  });

  it("no closing card: fires without a follow-up card", () => {
    assert.ok(has(withOverlays(base(), [hookOf(0)]), "noFollowup"));
    assert.ok(!has(base(), "noFollowup"));
  });

  it("long photo: fires past 4 s, not at 4 s", () => {
    const photos = (sec: number) => {
      const p = defaultPlan([{ assetId: "a", kind: "photo" }, { assetId: "b", kind: "video", durationSec: 6 }]);
      return withOverlays({ ...p, segments: p.segments.map((s, i) => (i === 0 ? { ...s, endSec: sec } : s)) }, [hookOf(0), closer]);
    };
    assert.ok(!has(photos(LONG_PHOTO_SEC), "longPhoto"));
    assert.deepEqual(tipsFor(photos(4.5)).find((t) => t.id === "longPhoto")?.values, { n: 1, sec: 4.5, max: LONG_PHOTO_SEC });
  });

  it("does not call a long video part a long photo", () => {
    assert.ok(!has(withOverlays(defaultPlan([{ assetId: "a", kind: "video", durationSec: 6 }]), [hookOf(0), closer]), "longPhoto"));
  });

  it("short video: fires under 7 s, not at 7 s", () => {
    const short = (d: number) => withOverlays(defaultPlan([{ assetId: "a", kind: "video", durationSec: d }]), [hookOf(0), closer]);
    assert.ok(!has(short(SHORT_VIDEO_SEC), "shortVideo"));
    assert.ok(has(short(6.9), "shortVideo"));
  });

  it("long video: fires over 45 s, not at 45 s", () => {
    const long = (d: number) => withOverlays(defaultPlan([{ assetId: "a", kind: "video", durationSec: 5 }, { assetId: "b", kind: "video", durationSec: d - 5 }]), [hookOf(0), closer]);
    assert.ok(!has(long(LONG_VIDEO_SEC), "longVideo"));
    assert.ok(has(long(46), "longVideo"));
  });

  it("heavy transition: fires past a third of the shorter part, not at a third", () => {
    const joined = (sec: number) => {
      const p = defaultPlan([{ assetId: "a", kind: "video", durationSec: 6 }, { assetId: "b", kind: "video", durationSec: 2.4 }]);
      return withOverlays({ ...p, segments: p.segments.map((s, i) => (i ? { ...s, transitionIn: { kind: "fade" as const, durationSec: sec } } : s)) }, [hookOf(0), closer]);
    };
    assert.ok(!has(joined(0.8), "heavyTransition"));
    const heavy = tipsFor(joined(0.9));
    assert.deepEqual(heavy.find((t) => t.id === "heavyTransition")?.values, { n: 2, sec: 0.9 });
    valid(joined(0.9));
  });

  it("a hard cut is never a heavy transition", () => {
    const p = defaultPlan([{ assetId: "a", kind: "video", durationSec: 6 }, { assetId: "b", kind: "video", durationSec: 3 }]);
    const cut = { ...p, segments: p.segments.map((s, i) => (i ? { ...s, transitionIn: { kind: "cut" as const, durationSec: 1 } } : s)) };
    assert.ok(!has(withOverlays(cut, [hookOf(0), closer]), "heavyTransition"));
  });

  it("busy memes: fires past a third of the video, not at a third", () => {
    // Memes are parts of their own, joined with cuts here so the sums are plain.
    const clip = (sec: number) => ({ ...defaultPlan([{ assetId: "a", kind: "video", durationSec: sec }]), overlays: [] });
    const memes = (clipSec: number, ...lengths: number[]) =>
      lengths.reduce<EditPlan>((p, len) => {
        const r = insertMeme(p, { templateId: "pov", fields: { situation: "a busy day" } }, { kind: "gap", index: p.segments.length }, len);
        assert.ok(r.ok);
        return { ...r.plan, segments: r.plan.segments.map((s) => ({ ...s, transitionIn: undefined })) };
      }, clip(clipSec));
    assert.ok(!has(memes(8, 4), "busyMemes"), "4 of 12 s is exactly a third");
    assert.deepEqual(tipsFor(memes(7, 2.5, 2.5)).find((t) => t.id === "busyMemes")?.values, { pct: 42 });
    assert.equal(BUSY_MEMES_SHARE, 1 / 3);
  });
});

describe("tipsFor shape", () => {
  it("orders by priority and keeps ids unique and known", () => {
    const plan = withOverlays(defaultPlan([{ assetId: "a", kind: "video", durationSec: 20 }]), []);
    const list = tipsFor(plan);
    assert.deepEqual(list.map((t) => t.id), ["noHook", "longShot", "noFollowup"]);
    assert.equal(new Set(list.map((t) => t.id)).size, list.length);
    assert.ok(list.every((t) => (TIP_IDS as readonly string[]).includes(t.id)));
  });

  it("handles a one-part plan with no overlays", () => {
    const plan = defaultPlan([{ assetId: "a", kind: "video", durationSec: 3 }]);
    assert.equal(plan.overlays.length, 0);
    assert.deepEqual(ids(plan), ["noHook", "shortVideo", "noFollowup"]);
  });

  it("handles a photo-only plan", () => {
    const plan = defaultPlan([{ assetId: "a", kind: "photo" }, { assetId: "b", kind: "photo" }]);
    assert.deepEqual(ids(plan), ["noHook", "shortVideo", "noFollowup"]);
    assert.deepEqual(ids(clean([8, 8])), []);
  });

  it("does not crash on a video that is all meme", () => {
    const r = insertMeme(defaultPlan([{ assetId: "a", kind: "video", durationSec: 1 }]), { templateId: "pov", fields: { situation: "x" } }, { kind: "gap", index: 0 }, 6);
    assert.ok(r.ok);
    assert.doesNotThrow(() => tipsFor(r.plan));
    assert.ok(has(r.plan, "busyMemes"));
  });
});

describe("tip texts", () => {
  it("every tip id has an English and a Hindi sentence", () => {
    const e = en.editor.tips as Record<string, string>;
    const h = hi.editor.tips as Record<string, string>;
    for (const id of TIP_IDS) {
      assert.ok(e[id]?.trim(), `en ${id}`);
      assert.ok(h[id]?.trim(), `hi ${id}`);
    }
  });

  it("every sentence only asks for numbers its tip supplies", () => {
    const plans: EditPlan[] = [];
    const base = defaultPlan([{ assetId: "a", kind: "video", durationSec: 20 }]);
    plans.push(withOverlays(base, [hookOf(3), closer]));
    const photo = defaultPlan([{ assetId: "a", kind: "photo" }, { assetId: "b", kind: "video", durationSec: 3 }]);
    const heavy = { ...photo, segments: photo.segments.map((s, i) => (i ? { ...s, transitionIn: { kind: "fade" as const, durationSec: 1 } } : { ...s, endSec: 5 })) };
    const busy = insertMeme(heavy, { templateId: "pov", fields: { situation: "x" } }, { kind: "gap", index: 0 }, 6);
    assert.ok(busy.ok);
    plans.push(withOverlays(heavy, []), busy.plan);
    for (const tip of plans.flatMap(tipsFor)) {
      for (const text of [en.editor.tips[tip.id], hi.editor.tips[tip.id]]) {
        for (const [, name] of text.matchAll(/\{(\w+)\}/g)) assert.ok(name in tip.values, `${tip.id} needs {${name}}`);
      }
    }
  });
});
