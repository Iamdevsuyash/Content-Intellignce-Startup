/**
 * Turns a validated `EditPlan` into the renderer-neutral `VideoTimeline`.
 *
 * The converter does not open files or draw anything: the caller supplies, for each source, its storage
 * key and a still (a video's poster frame, or the photo itself), plus a function that draws each overlay
 * template. That keeps this seam testable offline and leaves template art to the template libraries.
 *
 * Not carried yet: `plan.look` (the lighting sliders) has no field on `VideoTimeline`; the renderer chunk
 * adds one and maps it to ffmpeg filters.
 *
 * Known gap: `VideoTimeline` has one cross-fade length for the whole video, so when any join is not a
 * cut, every join cross-fades for the longest requested length (cuts included), and the video is
 * `planDuration` minus those extra overlaps. The plan already carries each join's kind and length; the
 * renderer chunk adds per-join transitions to the timeline and removes this limit.
 */
import { VIDEO_FPS, VIDEO_SIZE } from "@/lib/pipeline/schemas";
import type { TimelineImage, TimelineLayer, TimelineScene, VideoTimeline } from "@/lib/video/types";
import { planDuration, type EditPlan, type Overlay } from "./types";

export interface PlanSourceMedia {
  /** Storage key of the uploaded file (what `RenderContext.clipSource` resolves for videos). */
  storagePath: string;
  /** A video's poster frame (the stand-in when the renderer cannot open the clip), or the photo itself. */
  still: TimelineImage;
}

export interface PlanToTimelineInput {
  plan: EditPlan;
  /** Media for every source id in the plan. */
  media: Record<string, PlanSourceMedia>;
  /** Draws one overlay template as a frame-sized transparent PNG; null skips it (unknown template). */
  renderOverlay: (overlay: Overlay) => TimelineImage | null;
}

/** The cross-fade the timeline uses: the longest requested transition, or none when every join is a cut. */
export function timelineTransitionSec(plan: EditPlan): number {
  const secs = plan.segments.flatMap((s) => (s.transitionIn && s.transitionIn.kind !== "cut" ? [s.transitionIn.durationSec] : []));
  return secs.length ? Math.max(...secs) : 0;
}

export function planToTimeline({ plan, media, renderOverlay }: PlanToTimelineInput): VideoTimeline {
  const sources = new Map(plan.sources.map((s) => [s.id, s]));
  const scenes: TimelineScene[] = plan.segments.map((seg) => {
    const source = sources.get(seg.sourceId);
    const file = media[seg.sourceId];
    if (!source || !file) throw new Error(`No media for source "${seg.sourceId}".`);
    const isVideo = source.kind === "video";
    // A scene lasts exactly the range the user kept; the cross-fade eats into its end and the next
    // scene's start, so no footage they cut out is shown.
    return {
      id: seg.id,
      durationSec: seg.endSec - seg.startSec,
      background: file.still,
      clip: isVideo ? { storagePath: file.storagePath, durationSec: source.durationSec, trimStartSec: seg.startSec } : null,
      // A photo drifts slowly so a still does not feel frozen; video moves on its own.
      motion: isVideo ? "none" : "zoom-in",
      overlay: null,
      overlayInSec: 0,
      overlayFadeSec: 0,
    };
  });

  const layers: TimelineLayer[] = [];
  for (const o of plan.overlays) {
    const image = renderOverlay(o);
    if (image) layers.push({ id: o.id, overlay: image, startSec: o.startSec, durationSec: o.durationSec, fadeSec: 0 });
  }

  return { width: VIDEO_SIZE.width, height: VIDEO_SIZE.height, fps: VIDEO_FPS, transitionSec: timelineTransitionSec(plan), scenes, layers };
}

/** Numbers for the editor's "your video is N s" line. */
export function describePlan(plan: EditPlan): { durationSec: number; parts: number; transitions: number } {
  return {
    durationSec: planDuration(plan),
    parts: plan.segments.length,
    transitions: plan.segments.filter((s) => s.transitionIn && s.transitionIn.kind !== "cut").length,
  };
}
