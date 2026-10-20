/**
 * Memes as parts of the video. A meme is never laid over the footage: it is a short part of its own, a card we
 * draw, that sits between two clips. Adding one moves everything after it later, so nothing the owner filmed is
 * covered, and it joins the clips on both sides in the video's own transition style. Pure, so the browser editor
 * and the tests share it. Every function returns a plan that still passes `editPlanSchema`, or the plan it was
 * given (or a reason) when the change is not allowed.
 */
import { fitJoins, freshId, isContinuous, setJoin, splitPart } from "./cut";
import { DEFAULT_JOIN, movePart, noJoin, removePart } from "./default-plan";
import { MAX_MEME_IMAGES, memeById, missingMemeFields } from "./meme-templates";
import { frameAt, partSpans } from "./preview";
import { EDITOR_MAX_SEC, MAX_MEMES, MEME_PART_SEC, MIN_SEGMENT_SEC, planDuration, type EditPlan, type MemeSource, type Segment, type Transition, type TransitionKind } from "./types";

/** What a meme shows: a card and the owner's words and pictures for it. */
export interface MemeSpec {
  templateId: string;
  fields: Record<string, string>;
  /** Asset ids of the owner's pictures (panels or background). */
  images?: string[];
}

/**
 * Where a new meme goes: into the gap with `index` parts before it (0 = the very start), or inside a video part,
 * which is cut in two at `atSec` of its source so the meme sits between the halves.
 */
export type MemeSpot = { kind: "gap"; index: number } | { kind: "split"; segmentId: string; atSec: number };

export type InsertMemeResult = { ok: true; plan: EditPlan; segmentId: string } | { ok: false; reason: "unknown" | "blanks" | "full" | "too-long" };

/** A meme in the plan: its part, the card it draws and its 0-based place among the parts. */
export interface MemePart {
  segment: Segment;
  source: MemeSource;
  index: number;
}

/** Closer than this to either end of a video part, the playhead puts a meme beside the part instead of cutting it. */
export const SNAP_SEC = 0.4;

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** The memes in the plan, in the order they play. */
export function memePartsOf(plan: Pick<EditPlan, "sources" | "segments">): MemePart[] {
  const memes = new Map(plan.sources.flatMap((s) => (s.kind === "meme" ? [[s.id, s] as const] : [])));
  return plan.segments.flatMap((segment, index) => {
    const source = memes.get(segment.sourceId);
    return source ? [{ segment, source, index }] : [];
  });
}

export function memePartOf(plan: Pick<EditPlan, "sources" | "segments">, segmentId: string): MemePart | null {
  return memePartsOf(plan).find((m) => m.segment.id === segmentId) ?? null;
}

/**
 * The video's own join style, for the joins a meme brings: the kind most joins between different clips use (a
 * cut when that is what the owner chose), else a fade. Joins inside one cut-up clip are left out; they are not a
 * style but the same moment carrying on.
 */
export function houseJoin(plan: Pick<EditPlan, "segments">): Transition {
  const joins = plan.segments.flatMap((s, i) => (i > 0 && !isContinuous(plan.segments[i - 1], s) ? [s.transitionIn ?? { kind: "cut" as const, durationSec: DEFAULT_JOIN.durationSec }] : []));
  const counts = new Map<TransitionKind, number>();
  for (const j of joins) counts.set(j.kind, (counts.get(j.kind) ?? 0) + 1);
  // Most used first; on a tie a real transition beats a cut.
  const kind = [...counts].sort((a, b) => b[1] - a[1] || Number(a[0] === "cut") - Number(b[0] === "cut"))[0]?.[0];
  if (!kind) return { ...DEFAULT_JOIN };
  return { kind, durationSec: kind === "cut" ? DEFAULT_JOIN.durationSec : (joins.find((j) => j.kind === kind)?.durationSec ?? DEFAULT_JOIN.durationSec) };
}

/** Gives the named parts this join to the part before each; a pair too short for a transition gets a cut. */
function withJoin(plan: EditPlan, segmentIds: (string | undefined)[], join: Transition): EditPlan {
  return segmentIds.reduce<EditPlan>((p, id) => {
    if (!id) return p;
    const cut = { ...p, segments: p.segments.map((s) => (s.id === id ? noJoin(s) : s)) };
    return join.kind === "cut" ? cut : setJoin(cut, id, join.kind, join.durationSec);
  }, plan);
}

/** The gaps between two parts, where a meme can go, with the moment each one comes in the finished video. */
export function memeGaps(plan: Pick<EditPlan, "sources" | "segments">): { index: number; sec: number }[] {
  const spans = partSpans(plan);
  return spans.slice(1).map((span) => ({ index: span.index, sec: span.startSec }));
}

/**
 * Where a meme added at `sec` of the finished video goes. Inside a video part, far enough from both ends that the
 * halves stay, the part is cut in two there; anywhere else it goes to the nearer end of the part on screen.
 */
export function spotAt(plan: Pick<EditPlan, "sources" | "segments">, sec: number): MemeSpot | null {
  const frame = frameAt(partSpans(plan), sec);
  if (!frame) return null;
  const { span, atSec } = frame.main;
  const at = clamp(sec, span.startSec, span.endSec);
  const room = Math.max(SNAP_SEC, MIN_SEGMENT_SEC);
  if (span.kind === "video" && at - span.startSec >= room && span.endSec - at >= room) return { kind: "split", segmentId: span.id, atSec: round2(atSec) };
  return { kind: "gap", index: span.index + (at - span.startSec > span.endSec - at ? 1 : 0) };
}

/** The template's own blanks, trimmed, without empty ones; and no more pictures than it shows. */
function cleanSpec(spec: MemeSpec): Pick<MemeSource, "templateId" | "fields" | "images"> | null {
  const tpl = memeById(spec.templateId);
  if (!tpl) return null;
  const fields = Object.fromEntries(Object.entries(spec.fields).filter(([key, value]) => value.trim() && tpl.fields.some((fd) => fd.key === key)));
  return { templateId: tpl.id, fields, images: (spec.images ?? []).slice(0, Math.min(MAX_MEME_IMAGES, Math.max(1, tpl.images))) };
}

function freshSourceId(sources: EditPlan["sources"]): string {
  const used = new Set(sources.map((s) => s.id));
  for (let n = 1; ; n++) if (!used.has(`m${n}`)) return `m${n}`;
}

/**
 * Puts a meme into the video at `spot` for `durationSec` (1–6 s), joined to its neighbours in the video's style.
 * Refuses an unknown card, an empty blank, a third meme, or a video that would run past the limit even with the
 * meme at its shortest; otherwise a meme that does not fit at full length is shortened to what is left.
 */
export function insertMeme(plan: EditPlan, spec: MemeSpec, spot: MemeSpot, durationSec: number = MEME_PART_SEC.default): InsertMemeResult {
  const meme = cleanSpec(spec);
  if (!meme) return { ok: false, reason: "unknown" };
  if (missingMemeFields(meme.templateId, meme.fields).length) return { ok: false, reason: "blanks" };
  if (memePartsOf(plan).length >= MAX_MEMES) return { ok: false, reason: "full" };
  const style = houseJoin(plan);

  let base = plan;
  let index: number;
  if (spot.kind === "split") {
    const at = plan.segments.findIndex((s) => s.id === spot.segmentId);
    if (at < 0) return { ok: false, reason: "unknown" };
    // A cut that is not allowed (too near an end) leaves the part whole and the meme goes after it.
    base = splitPart(plan, spot.segmentId, spot.atSec);
    index = at + 1;
  } else index = clamp(Math.round(spot.index), 0, plan.segments.length);

  const source: MemeSource = { id: freshSourceId(base.sources), kind: "meme", ...meme };
  const part: Segment = { id: freshId(base.segments), sourceId: source.id, startSec: 0, endSec: round2(clamp(durationSec, MEME_PART_SEC.min, MEME_PART_SEC.max)) };
  // The part after the meme now follows the meme, so the join it had (to the part before) no longer applies.
  const segments = [...base.segments.slice(0, index), part, ...base.segments.slice(index).map((s, i) => (i === 0 ? noJoin(s) : s))];
  let next = withJoin({ ...base, sources: [...base.sources, source], segments }, [part.id, segments[index + 1]?.id], style);

  const over = planDuration(next) - EDITOR_MAX_SEC;
  if (over > 0.001) {
    // Rounded down to the hundredth, past float dust (2.5 - 0.7 is 1.7999…).
    next = setMemeLength(next, part.id, Math.floor((part.endSec - over) * 100 + 1e-6) / 100);
    if (planDuration(next) > EDITOR_MAX_SEC + 0.001) return { ok: false, reason: "too-long" };
  }
  return { ok: true, plan: next, segmentId: part.id };
}

/** Changes what a meme shows (its card, words or pictures); where it sits stays. An emptied blank is kept out while the owner types. */
export function updateMemePart(plan: EditPlan, segmentId: string, edit: Partial<MemeSpec>): EditPlan {
  const found = memePartOf(plan, segmentId);
  if (!found) return plan;
  const { source } = found;
  const meme = cleanSpec({ templateId: edit.templateId ?? source.templateId, fields: edit.fields ?? source.fields ?? {}, images: edit.images ?? source.images ?? [] });
  if (!meme) return plan;
  return { ...plan, sources: plan.sources.map((s) => (s.id === source.id ? { ...source, ...meme } : s)) };
}

/** Sets how long a meme stays (1–6 s). A change that would take the video past the limit is refused. */
export function setMemeLength(plan: EditPlan, segmentId: string, seconds: number): EditPlan {
  const found = memePartOf(plan, segmentId);
  if (!found || !Number.isFinite(seconds)) return plan;
  const length = round2(clamp(seconds, MEME_PART_SEC.min, MEME_PART_SEC.max));
  if (length === found.segment.endSec) return plan;
  const next = fitJoins({ ...plan, segments: plan.segments.map((s) => (s.id === segmentId ? { ...s, startSec: 0, endSec: length } : s)) });
  return planDuration(next) > EDITOR_MAX_SEC + 0.001 ? plan : next;
}

/** Takes a meme out; the clips either side of it join again in the video's style. */
export function removeMemePart(plan: EditPlan, segmentId: string): EditPlan {
  const found = memePartOf(plan, segmentId);
  if (!found) return plan;
  const style = houseJoin(plan);
  const next = removePart(plan, segmentId);
  return withJoin(next, [next.segments[found.index]?.id], style);
}

/** Moves a meme one gap earlier (-1) or later (+1); the joins around both places take the video's style. */
export function moveMemePart(plan: EditPlan, segmentId: string, by: -1 | 1): EditPlan {
  const found = memePartOf(plan, segmentId);
  if (!found) return plan;
  const moved = movePart(plan, segmentId, by);
  if (moved === plan) return plan;
  const lo = Math.min(found.index, found.index + by);
  const touched = moved.segments.slice(Math.max(1, lo), lo + 3).map((s) => s.id);
  return withJoin(moved, touched, houseJoin(plan));
}
