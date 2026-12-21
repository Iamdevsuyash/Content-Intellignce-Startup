/**
 * Video rendering contract — provider-neutral.
 *
 * Sitare decides everything that makes the video: the words, the pictures, the order and timing
 * of scenes, the camera motion and the typeset overlays. A renderer is infrastructure: it only
 * turns this timeline into an MP4. Swapping ffmpeg for a hosted renderer (Shotstack today; others
 * such as Creatomate or a Canva export later) changes nothing upstream.
 */
import type { Motion, Transition } from "@/lib/pipeline/schemas";

export type VideoRendererName = "ffmpeg" | "shotstack" | "remote";

export interface TimelineImage {
  bytes: Uint8Array;
  mimeType: "image/jpeg" | "image/png";
  width: number;
  height: number;
}

/** Any file a renderer reads. */
export interface TimelineMedia {
  bytes: Uint8Array;
  mimeType: string;
}

/** One audio track for the whole video (the narration), starting at 0. */
export interface TimelineAudio extends TimelineMedia {
  mimeType: "audio/wav";
  durationSec: number;
}

/**
 * A business video clip that plays as a scene's background instead of a still picture. Its own
 * sound is never used. The renderer resolves `storagePath` through `RenderContext.clipSource`.
 */
export interface TimelineClip {
  storagePath: string;
  /** Length of the whole clip, seconds. */
  durationSec: number;
  /** Where in the clip this scene starts playing. */
  trimStartSec: number;
}

/** How a scene joins the one before it; `cut` is a hard join, the others overlap the two for `durationSec`. */
export type JoinKind = "cut" | "fade" | "slide" | "wipe" | "zoom" | "whip";

export interface TimelineJoin {
  kind: JoinKind;
  durationSec: number;
}

/**
 * How far each lighting slider at ±1 moves the picture: brightness adds up to ±0.2 to luma, contrast and
 * saturation scale by up to ±40 % and ±60 %, and warmth shifts red against blue by up to 0.2. Shared by
 * the renderer and the editor's live preview so the two stay in step.
 */
export const LOOK_SCALE = { brightness: 0.2, contrast: 0.4, saturation: 0.6, warmth: 0.2 } as const;

/** Manual lighting and colour sliders, -1..1, 0 = untouched. */
export interface TimelineLook {
  brightness: number;
  contrast: number;
  saturation: number;
  /** Negative is cooler, positive is warmer. */
  warmth: number;
}

export interface TimelineScene {
  id: string;
  /** Seconds on screen, including the cross-fade into the next scene. */
  durationSec: number;
  /**
   * How this scene joins the one before it. When any scene sets it the timeline is in per-join mode:
   * each join uses its own kind and length (no value means a cut) and `VideoTimeline.transitionSec` is
   * ignored. When no scene sets it, every join cross-fades for `transitionSec` as before.
   */
  transitionIn?: TimelineJoin | null;
  /** Picture that fills the frame (same aspect ratio, may be larger so motion stays sharp). With a `clip` it is the stand-in used if the clip cannot be opened. */
  background: TimelineImage;
  /** A moving background that replaces the picture (and its camera motion) when the renderer can open it. */
  clip?: TimelineClip | null;
  motion: Motion;
  /** Frame-sized transparent PNG drawn over the picture (text, scrim, logo). */
  overlay: TimelineImage | null;
  /** When the overlay starts fading in, in seconds from the start of the scene. */
  overlayInSec: number;
  /** Fade-in length in seconds; 0 shows the overlay at once (the opening frame doubles as the cover). */
  overlayFadeSec: number;
}

/**
 * A frame-sized transparent picture drawn over the finished scenes (above their cross-fades) for a
 * stretch of the video: the AI-generated mark and the doctor/contact strip that regulated
 * businesses must show. Unlike a scene's overlay it does not fade with its scene.
 */
export interface TimelineLayer {
  id: string;
  overlay: TimelineImage;
  /** Seconds from the start of the video. */
  startSec: number;
  durationSec: number;
  /** Fade-in length in seconds; 0 shows the layer at once. */
  fadeSec: number;
}

export interface VideoTimeline {
  width: number;
  height: number;
  fps: number;
  /** Length of the transition between consecutive scenes in seconds; 0 is a hard cut. */
  transitionSec: number;
  /** How scenes give way to each other; absent means a cross-fade. */
  transition?: Transition;
  scenes: TimelineScene[];
  /** Layers above all scenes (see `TimelineLayer`); absent or empty for none. */
  layers?: TimelineLayer[];
  /** Narration under the whole video; absent or null for a silent video. */
  audio?: TimelineAudio | null;
  /** Lighting and colour for the pictures and clips (not the layers above them); absent for none. */
  look?: TimelineLook | null;
}

export interface RenderedVideo {
  bytes: Uint8Array;
  mimeType: "video/mp4";
  width: number;
  height: number;
  durationSec: number;
  renderer: VideoRendererName;
  renderMs: number;
  costUsd: number;
}

export interface RenderContext {
  /**
   * Makes a file downloadable at a URL, for renderers that run elsewhere. Returns null when the
   * storage backend cannot hand out URLs (local disk).
   */
  publish?: (name: string, file: TimelineMedia) => Promise<string | null>;
  /** Epoch ms by which the render must finish. */
  deadline?: number;
  /** Something the renderer can open for a clip in storage (a local path or a URL), or null if it cannot be reached. */
  clipSource?: (storagePath: string) => Promise<string | null>;
}

export interface VideoRenderer {
  readonly name: VideoRendererName;
  render(timeline: VideoTimeline, ctx?: RenderContext): Promise<RenderedVideo>;
}

export class VideoRenderError extends Error {
  constructor(
    message: string,
    readonly renderer?: VideoRendererName,
  ) {
    super(message);
    this.name = "VideoRenderError";
  }
}

/** Usual overlay fade-in length, seconds. */
export const OVERLAY_FADE_SEC = 0.5;

/** Whole frames a scene lasts; renderers and reports both count in frames so they agree. */
export function sceneFrames(scene: Pick<TimelineScene, "durationSec">, fps: number): number {
  return Math.max(1, Math.round(scene.durationSec * fps));
}

/** Whether any scene sets its own join (see `TimelineScene.transitionIn`). */
export function hasPerJoin(t: VideoTimeline): boolean {
  return t.scenes.some((s) => s.transitionIn);
}

/** Seconds scene `k` overlaps the one before it: 0 for the first scene and for a cut. */
export function joinOverlap(t: VideoTimeline, k: number): number {
  if (k <= 0) return 0;
  if (!hasPerJoin(t)) return t.transitionSec;
  const join = t.scenes[k].transitionIn;
  return join && join.kind !== "cut" ? join.durationSec : 0;
}

/** Start of each scene on the timeline: scenes overlap by their join. */
export function sceneStarts(t: VideoTimeline): number[] {
  const starts: number[] = [];
  let at = 0;
  t.scenes.forEach((scene, k) => {
    at -= joinOverlap(t, k);
    starts.push(round3(at));
    at += sceneFrames(scene, t.fps) / t.fps;
  });
  return starts;
}

/** Total length of the rendered video in seconds. */
export function timelineDuration(t: VideoTimeline): number {
  const frames = t.scenes.reduce((s, scene) => s + sceneFrames(scene, t.fps), 0);
  const overlap = t.scenes.reduce((s, _, k) => s + joinOverlap(t, k), 0);
  return round3(frames / t.fps - overlap);
}

export function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}
