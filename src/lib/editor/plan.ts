/**
 * Turns a validated `EditPlan` into the renderer-neutral `VideoTimeline`.
 *
 * The converter does not open files or draw anything: the caller supplies, for each source, its storage
 * key and a still (a video's poster frame, the photo itself, or a meme card already drawn as a full frame),
 * plus a function that draws each overlay template. That keeps this seam testable offline and leaves template
 * art to the template libraries.
 *
 * Every join keeps its own kind and length (`TimelineScene.transitionIn`; no transition means a cut), so
 * the rendered length equals `planDuration`. The lighting sliders become `VideoTimeline.look`.
 */
import { VIDEO_FPS, VIDEO_SIZE } from "@/lib/pipeline/schemas";
import type { TimelineImage, TimelineLayer, TimelineLook, TimelineScene, VideoTimeline } from "@/lib/video/types";
import { partSpans, visibleStretches } from "./preview";
import { planDuration, type EditPlan, type Overlay } from "./types";

export interface PlanSourceMedia {
  /** Storage key of the uploaded file (what `RenderContext.clipSource` resolves for videos); empty for a meme. */
  storagePath: string;
  /** A video's poster frame (the stand-in when the renderer cannot open the clip), the photo itself, or the drawn meme. */
  still: TimelineImage;
}

export interface PlanToTimelineInput {
  plan: EditPlan;
  /** Media for every source id in the plan. */
  media: Record<string, PlanSourceMedia>;
  /** Draws one overlay template as a frame-sized transparent PNG; null skips it (unknown template). */
  renderOverlay: (overlay: Overlay) => TimelineImage | null;
}

export function planToTimeline({ plan, media, renderOverlay }: PlanToTimelineInput): VideoTimeline {
  const sources = new Map(plan.sources.map((s) => [s.id, s]));
  const scenes: TimelineScene[] = plan.segments.map((seg, i) => {
    const source = sources.get(seg.sourceId);
    const file = media[seg.sourceId];
    if (!source || !file) throw new Error(`No media for source "${seg.sourceId}".`);
    const isVideo = source.kind === "video";
    // A scene lasts exactly the range the user kept; the cross-fade eats into its end and the next
    // scene's start, so no footage they cut out is shown.
    return {
      id: seg.id,
      durationSec: seg.endSec - seg.startSec,
      transitionIn: i > 0 && seg.transitionIn ? { kind: seg.transitionIn.kind, durationSec: seg.transitionIn.durationSec } : null,
      background: file.still,
      clip: isVideo ? { storagePath: file.storagePath, durationSec: source.durationSec, trimStartSec: seg.startSec } : null,
      // A photo drifts slowly so a still does not feel frozen; video moves on its own, and a meme holds still to be read.
      motion: source.kind === "photo" ? "zoom-in" : "none",
      overlay: null,
      overlayInSec: 0,
      overlayFadeSec: 0,
    };
  });

  // A card keeps off the meme parts: a meme sits alone on screen, so the card is cut around each one.
  const spans = partSpans(plan);
  const layers: TimelineLayer[] = [];
  for (const o of plan.overlays) {
    const image = renderOverlay(o);
    if (!image) continue;
    visibleStretches(o.startSec, o.startSec + o.durationSec, spans).forEach(([from, to], k) => {
      layers.push({ id: k ? `${o.id}-${k + 1}` : o.id, overlay: image, startSec: from, durationSec: Math.round((to - from) * 1000) / 1000, fadeSec: 0 });
    });
  }

  const look: TimelineLook | null = Object.values(plan.look).some((v) => v !== 0) ? { ...plan.look } : null;
  // `transitionSec` is unused in per-join mode; scenes carry their own joins.
  return { width: VIDEO_SIZE.width, height: VIDEO_SIZE.height, fps: VIDEO_FPS, transitionSec: 0, scenes, layers, look };
}

/** Numbers for the editor's "your video is N s" line. */
export function describePlan(plan: EditPlan): { durationSec: number; parts: number; transitions: number } {
  return {
    durationSec: planDuration(plan),
    parts: plan.segments.length,
    transitions: plan.segments.filter((s) => s.transitionIn && s.transitionIn.kind !== "cut").length,
  };
}
