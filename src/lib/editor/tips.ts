/**
 * Plain-rule tips for the finished video. Pure: no model, no network, so they update the moment the plan does.
 *
 * `tipsFor` reads only the plan and returns the tips that apply, most important first. A tip carries a
 * stable `id` (its sentence is saved under `editor.tips.<id>` in English and Hindi) and the numbers that
 * sentence needs. Every threshold below is a PROPOSAL and needs human review before it ships.
 */
import { overlayOf } from "./overlays";
import { planDuration, type EditPlan } from "./types";

/** The hook should start at the very first frames; later than this, people have scrolled on. */
export const LATE_HOOK_SEC = 2;
/** A single uncut shot longer than this starts to drag. */
export const LONG_SHOT_SEC = 8;
/** A photo on screen longer than this feels stuck. */
export const LONG_PHOTO_SEC = 4;
/** Shorter than this the video is over before it says anything. */
export const SHORT_VIDEO_SEC = 7;
/** Longer than this, fewer people watch to the end. */
export const LONG_VIDEO_SEC = 45;
/** A transition may take at most this share of the shorter part it joins. */
export const HEAVY_TRANSITION_SHARE = 1 / 3;
/** Memes may cover at most this share of the video, so the owner's own footage still shows. */
export const BUSY_MEMES_SHARE = 1 / 3;

/** Highest priority first. */
export const TIP_IDS = ["noHook", "lateHook", "shortVideo", "longVideo", "longShot", "longPhoto", "noFollowup", "heavyTransition", "busyMemes"] as const;
export type TipId = (typeof TIP_IDS)[number];

/** "warn" is likely to cost views; "hint" is a nice-to-have. */
export type TipSeverity = "warn" | "hint";

export interface Tip {
  id: TipId;
  severity: TipSeverity;
  /** The numbers the sentence uses (`{sec}`, `{n}`, ...); one-decimal seconds, 1-based part numbers, whole percents. */
  values: Record<string, number>;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
/** Strictly greater, ignoring float dust (5.1 - 1.1 is not exactly 4). */
const over = (value: number, limit: number) => round3(value) > round3(limit);

/** Seconds of the video covered by at least one meme (overlapping memes count once). */
function memeCoverSec(plan: EditPlan, total: number): number {
  const spans = plan.overlays
    .filter((o) => o.kind === "meme")
    .map((o) => [Math.max(0, o.startSec), Math.min(total, o.startSec + o.durationSec)] as const)
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let reach = 0;
  for (const [from, to] of spans) {
    covered += Math.max(0, to - Math.max(from, reach));
    reach = Math.max(reach, to);
  }
  return covered;
}

/** The tips that apply to this plan, most important first; empty when nothing needs saying. */
export function tipsFor(plan: EditPlan): Tip[] {
  const total = planDuration(plan);
  const sourceKind = new Map(plan.sources.map((s) => [s.id, s.kind]));
  const parts = plan.segments.map((seg, i) => ({ n: i + 1, seg, len: seg.endSec - seg.startSec, kind: sourceKind.get(seg.sourceId) }));
  const found = new Map<TipId, Tip>();
  const add = (id: TipId, severity: TipSeverity, values: Record<string, number> = {}) => found.set(id, { id, severity, values });

  const hook = overlayOf(plan, "hook");
  if (!hook) add("noHook", "warn");
  else if (over(hook.startSec, LATE_HOOK_SEC)) add("lateHook", "warn", { sec: round1(hook.startSec), max: LATE_HOOK_SEC });

  if (parts.length && total > 0 && over(SHORT_VIDEO_SEC, total)) add("shortVideo", "hint", { sec: round1(total), min: SHORT_VIDEO_SEC });
  if (over(total, LONG_VIDEO_SEC)) add("longVideo", "hint", { sec: round1(total), max: LONG_VIDEO_SEC });

  const longShot = parts.find((p) => over(p.len, LONG_SHOT_SEC));
  if (longShot) add("longShot", "hint", { n: longShot.n, sec: round1(longShot.len), max: LONG_SHOT_SEC });

  const longPhoto = parts.find((p) => p.kind === "photo" && over(p.len, LONG_PHOTO_SEC));
  if (longPhoto) add("longPhoto", "hint", { n: longPhoto.n, sec: round1(longPhoto.len), max: LONG_PHOTO_SEC });

  if (!overlayOf(plan, "followup")) add("noFollowup", "hint");

  const heavy = parts.find((p, i) => {
    const join = p.seg.transitionIn;
    return i > 0 && join && join.kind !== "cut" && over(join.durationSec, Math.min(p.len, parts[i - 1].len) * HEAVY_TRANSITION_SHARE);
  });
  if (heavy) add("heavyTransition", "hint", { n: heavy.n, sec: round1(heavy.seg.transitionIn?.durationSec ?? 0) });

  const memeSec = memeCoverSec(plan, total);
  if (total > 0 && over(memeSec, total * BUSY_MEMES_SHARE)) add("busyMemes", "hint", { pct: Math.round((memeSec / total) * 100) });

  return TIP_IDS.flatMap((id) => found.get(id) ?? []);
}
