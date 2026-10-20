/**
 * Cutting a video part: moving its start and end, splitting it into chunks, and the timing the filmstrip
 * needs. Pure, so the browser editor and the tests share it. Every function returns a plan that still
 * passes `editPlanSchema`, or the plan it was given when the change is not allowed.
 */
import { noJoin } from "./default-plan";
import { DEFAULT_TRANSITION_SEC, EDITOR_MAX_SEC, MIN_SEGMENT_SEC, TRANSITION_RANGE, planDuration, type EditPlan, type Segment, type TransitionKind } from "./types";

/** One frame at the editor's frame rate, the smallest step the "frame by frame" buttons take. */
export const FRAME_SEC = 1 / 30;

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** The video source a part plays from, or null for a photo part or an unknown part. */
export function videoSourceOf(plan: EditPlan, segmentId: string): { segment: Segment; durationSec: number } | null {
  const segment = plan.segments.find((s) => s.id === segmentId);
  const source = segment && plan.sources.find((s) => s.id === segment.sourceId);
  return segment && source?.kind === "video" ? { segment, durationSec: source.durationSec } : null;
}

/** Shortens any join that is now too long for the parts either side of it (at most half the shorter one). */
export function fitJoins(plan: EditPlan): EditPlan {
  const segments = plan.segments.map((s, i) => {
    const join = s.transitionIn;
    if (i === 0 || !join || join.kind === "cut") return s;
    const room = Math.min(s.endSec - s.startSec, plan.segments[i - 1].endSec - plan.segments[i - 1].startSec) / 2;
    return join.durationSec > room ? { ...s, transitionIn: { ...join, durationSec: round2(Math.max(TRANSITION_RANGE.min, room)) } } : s;
  });
  return { ...plan, segments };
}

/**
 * Moves a video part's start and end. Both are kept inside the video, at least `MIN_SEGMENT_SEC` apart
 * (the end the user did not touch gives way), and a change that would push the finished video over the
 * limit is refused.
 */
export function setRange(plan: EditPlan, segmentId: string, startSec: number, endSec: number): EditPlan {
  const found = videoSourceOf(plan, segmentId);
  if (!found || !Number.isFinite(startSec) || !Number.isFinite(endSec)) return plan;
  const { durationSec } = found;
  const movedStart = Math.abs(startSec - found.segment.startSec) > Math.abs(endSec - found.segment.endSec);
  let start = clamp(startSec, 0, durationSec);
  let end = clamp(endSec, 0, durationSec);
  if (end - start < MIN_SEGMENT_SEC) {
    if (movedStart) start = Math.max(0, end - MIN_SEGMENT_SEC);
    else end = Math.min(durationSec, start + MIN_SEGMENT_SEC);
    if (end - start < MIN_SEGMENT_SEC) return plan;
  }
  const next = fitJoins({ ...plan, segments: plan.segments.map((s) => (s.id === segmentId ? { ...s, startSec: round2(start), endSec: round2(end) } : s)) });
  return planDuration(next) > EDITOR_MAX_SEC ? plan : next;
}

/** An id not used by any part, such as `p7`. */
export function freshId(segments: Segment[]): string {
  const used = new Set(segments.map((s) => s.id));
  for (let n = segments.length + 1; ; n++) if (!used.has(`p${n}`)) return `p${n}`;
}

/**
 * Splits a video part in two at a time in the source video. The first piece keeps the part's join; the
 * second follows it with a hard cut, so playback looks unchanged until the user adds a transition or
 * drops one piece. Refused when either piece would be shorter than `MIN_SEGMENT_SEC`.
 */
export function splitPart(plan: EditPlan, segmentId: string, atSec: number): EditPlan {
  const found = videoSourceOf(plan, segmentId);
  if (!found || !Number.isFinite(atSec)) return plan;
  const { segment } = found;
  const at = round2(atSec);
  if (at - segment.startSec < MIN_SEGMENT_SEC || segment.endSec - at < MIN_SEGMENT_SEC) return plan;
  const second: Segment = { id: freshId(plan.segments), sourceId: segment.sourceId, startSec: at, endSec: segment.endSec };
  const segments = plan.segments.flatMap((s) => (s.id === segmentId ? [{ ...s, endSec: at }, second] : [s]));
  return fitJoins({ ...plan, segments });
}

/** Longest transition that fits where a part begins (half the shorter of it and the part before, at most 1 s); 0 for the first part. */
export function joinRoom(plan: EditPlan, segmentId: string): number {
  const i = plan.segments.findIndex((s) => s.id === segmentId);
  if (i <= 0) return 0;
  const len = (s: Segment) => s.endSec - s.startSec;
  return Math.floor(Math.min(TRANSITION_RANGE.max, Math.min(len(plan.segments[i]), len(plan.segments[i - 1])) / 2) * 100) / 100;
}

/**
 * Sets how a part begins. "cut" removes any transition; another kind gets a length that fits between the
 * two parts. Refused for the first part, and for a transition when the parts are too short for one.
 */
export function setJoin(plan: EditPlan, segmentId: string, kind: TransitionKind, durationSec: number = DEFAULT_TRANSITION_SEC): EditPlan {
  const i = plan.segments.findIndex((s) => s.id === segmentId);
  if (i <= 0) return plan;
  if (kind === "cut") return { ...plan, segments: plan.segments.map((s) => (s.id === segmentId ? noJoin(s) : s)) };
  const room = joinRoom(plan, segmentId);
  if (room < TRANSITION_RANGE.min) return plan;
  const length = round2(clamp(Number.isFinite(durationSec) ? durationSec : DEFAULT_TRANSITION_SEC, TRANSITION_RANGE.min, room));
  return { ...plan, segments: plan.segments.map((s) => (s.id === segmentId ? { ...s, transitionIn: { kind, durationSec: length } } : s)) };
}

/** Two chunks of one clip with nothing cut out between them: the same moment carrying on, not a change of shot. */
export function isContinuous(prev: Pick<Segment, "sourceId" | "endSec">, next: Pick<Segment, "sourceId" | "startSec">): boolean {
  return prev.sourceId === next.sourceId && Math.abs(next.startSec - prev.endSec) < 0.01;
}

/**
 * Gives every change of shot the same transition in one tap. A pair too short for a transition gets a cut, the
 * first part never has one, and a clip that was only split keeps its hard cut (a fade there would look like a glitch).
 */
export function setAllJoins(plan: EditPlan, kind: TransitionKind, durationSec: number = DEFAULT_TRANSITION_SEC): EditPlan {
  return plan.segments.reduce<EditPlan>((p, s, i) => {
    if (i === 0 || isContinuous(plan.segments[i - 1], s)) return p;
    const next = setJoin(p, s.id, kind, durationSec);
    return next === p && kind !== "cut" ? setJoin(p, s.id, "cut") : next;
  }, plan);
}

/** The transition every change of shot uses, "mixed" when they differ, or null when there is only one shot. */
export function joinStyleOf(plan: Pick<EditPlan, "segments">): TransitionKind | "mixed" | null {
  const kinds = new Set(plan.segments.flatMap((s, i) => (i > 0 && !isContinuous(plan.segments[i - 1], s) ? [s.transitionIn?.kind ?? "cut"] : [])));
  if (kinds.size === 0) return null;
  return kinds.size === 1 ? [...kinds][0] : "mixed";
}

/** Moves a time in the source by whole frames, staying inside the video. */
export function stepFrames(timeSec: number, frames: number, durationSec: number): number {
  return round2(clamp(timeSec + frames * FRAME_SEC, 0, durationSec));
}

/** Where to grab filmstrip thumbnails: the middle of each of `count` equal slices of the video. */
export function thumbTimes(durationSec: number, count: number): number[] {
  if (!(durationSec > 0) || count < 1) return [];
  return Array.from({ length: count }, (_, i) => round2(((i + 0.5) * durationSec) / count));
}

/** How many thumbnails fit a strip of this width (about one per 56 px, between 6 and 24). */
export function thumbCount(widthPx: number): number {
  return clamp(Math.round(widthPx / 56), 6, 24);
}

/** `0:08.4` style time for the selection bar. */
export function formatTime(sec: number): string {
  // Counted in whole tenths, so 11.2 (stored as 11.1999…) reads 0:11.2.
  const tenths = Math.round(Math.max(0, sec) * 10);
  const whole = Math.floor(tenths / 10);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}.${tenths % 10}`;
}
