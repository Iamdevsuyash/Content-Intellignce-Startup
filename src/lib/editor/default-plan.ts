/**
 * Starting point and housekeeping for the editor's plan, pure so the browser and the tests share it.
 * `defaultPlan` lays the chosen files end to end; `pruneUnusedSources` drops sources no part uses.
 */
import { EDITOR_MAX_SEC, MIN_SEGMENT_SEC, PHOTO_MAX_SEC, editPlanSchema, planDuration, type EditContext, type EditPlan } from "./types";

/** How long a photo stays on screen until the user changes it. */
export const DEFAULT_PHOTO_SEC = 3;

export interface EditorMedia {
  assetId: string;
  kind: "video" | "photo";
  /** Length of a video, seconds. */
  durationSec?: number;
}

/**
 * Chosen files in order, each shown whole (a photo for `DEFAULT_PHOTO_SEC`), joined with hard cuts. If
 * they run longer than the editor allows, the last part is shortened and later ones are dropped.
 */
export function defaultPlan(media: EditorMedia[], context: Partial<EditContext> = {}): EditPlan {
  const sources: EditPlan["sources"] = [];
  const segments: EditPlan["segments"] = [];
  let used = 0;
  media.forEach((m, i) => {
    const left = EDITOR_MAX_SEC - used;
    if (left < MIN_SEGMENT_SEC) return;
    const whole = m.kind === "video" ? Math.min(m.durationSec ?? 0, EDITOR_MAX_SEC) : DEFAULT_PHOTO_SEC;
    const length = Math.min(whole, left);
    if (length < MIN_SEGMENT_SEC) return;
    const id = `s${i}`;
    sources.push(m.kind === "video" ? { id, assetId: m.assetId, kind: "video", durationSec: Math.min(m.durationSec ?? 0, EDITOR_MAX_SEC) } : { id, assetId: m.assetId, kind: "photo" });
    segments.push({ id: `p${i}`, sourceId: id, startSec: 0, endSec: round2(length) });
    used += length;
  });
  return editPlanSchema.parse({ version: 1, sources, segments, context: { description: context.description ?? "", tags: context.tags ?? [] } });
}

/** The plan without sources that no part uses (a removed part must not make the render open its file). */
export function pruneUnusedSources(plan: EditPlan): EditPlan {
  const used = new Set(plan.segments.map((s) => s.sourceId));
  return { ...plan, sources: plan.sources.filter((s) => used.has(s.id)) };
}

/** Sets how long a photo part stays on screen, within the allowed range. Other parts are unchanged. */
export function setPhotoLength(plan: EditPlan, segmentId: string, seconds: number): EditPlan {
  const length = round2(Math.max(MIN_SEGMENT_SEC, Math.min(PHOTO_MAX_SEC, seconds)));
  const photo = new Set(plan.sources.filter((s) => s.kind === "photo").map((s) => s.id));
  return { ...plan, segments: plan.segments.map((s) => (s.id === segmentId && photo.has(s.sourceId) ? { ...s, startSec: 0, endSec: length } : s)) };
}

/** A part without its join to the one before it. */
export const noJoin = (s: EditPlan["segments"][number]): EditPlan["segments"][number] => {
  const { transitionIn, ...rest } = s;
  void transitionIn;
  return rest;
};

/** Moves a part one place earlier (-1) or later (+1). Joins belong to a pair, so those around the move are cleared. */
export function movePart(plan: EditPlan, segmentId: string, by: -1 | 1): EditPlan {
  const from = plan.segments.findIndex((s) => s.id === segmentId);
  const to = from + by;
  if (from < 0 || to < 0 || to >= plan.segments.length) return plan;
  const moved = [...plan.segments];
  [moved[from], moved[to]] = [moved[to], moved[from]];
  const lo = Math.min(from, to);
  const hi = Math.max(from, to) + 1;
  return { ...plan, segments: moved.map((s, i) => (i === 0 || (i >= lo && i <= hi) ? noJoin(s) : s)) };
}

/** Removes a part; the part after it loses its join (it now follows a different part). */
export function removePart(plan: EditPlan, segmentId: string): EditPlan {
  const at = plan.segments.findIndex((s) => s.id === segmentId);
  if (at < 0) return plan;
  const segments = plan.segments.filter((s) => s.id !== segmentId).map((s, i) => (i === 0 || i === at ? noJoin(s) : s));
  return pruneUnusedSources({ ...plan, segments });
}

/** Seconds a finished plan lasts, or 0 when it has no parts. */
export function lengthOf(plan: EditPlan): number {
  return plan.segments.length ? planDuration(plan) : 0;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
