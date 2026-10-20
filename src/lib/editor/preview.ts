/**
 * Where everything sits on the finished video, for the editor's live preview and its timeline. Pure.
 *
 * The maths follows the ffmpeg renderer (`src/lib/video/ffmpeg.ts`): a part lasts exactly the range the owner
 * kept, a non-cut join overlaps the end of the part before it by its length (an `xfade` starting that much
 * before the chain's end), a photo zooms from 1 to `1 + PHOTO_ZOOM` over its time on screen, a meme part is a
 * still card, and the cards switch on for their stretch with no fade, except while a meme part is on screen.
 * The preview only approximates how a transition looks, never when it happens.
 */
import type { EditPlan, Overlay, TransitionKind } from "./types";

/** How far a photo zooms over its time on screen; the renderer's `MOTION_ZOOM` (a test keeps them equal). */
export const PHOTO_ZOOM = 0.1;

/** One part on the finished video. */
export interface PartSpan {
  id: string;
  /** 0-based position in the video. */
  index: number;
  sourceId: string;
  kind: "video" | "photo" | "meme";
  /** Where the part starts and ends on the finished video, seconds. */
  startSec: number;
  endSec: number;
  /** Where the part starts in its own video (0 for a photo or a meme). */
  fromSec: number;
  /** How long the part overlaps the one before it (0 for a cut or the first part). */
  inSec: number;
  /** How it joins the part before it; null for a cut or the first part. */
  transition: TransitionKind | null;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Every part in order with its place on the finished video. */
export function partSpans(plan: Pick<EditPlan, "sources" | "segments">): PartSpan[] {
  const kinds = new Map(plan.sources.map((s) => [s.id, s.kind]));
  const spans: PartSpan[] = [];
  let acc = 0;
  plan.segments.forEach((seg, i) => {
    const length = seg.endSec - seg.startSec;
    const join = i > 0 && seg.transitionIn && seg.transitionIn.kind !== "cut" ? seg.transitionIn : null;
    const inSec = join ? join.durationSec : 0;
    const startSec = round3(acc - inSec);
    spans.push({
      id: seg.id,
      index: i,
      sourceId: seg.sourceId,
      kind: kinds.get(seg.sourceId) ?? "video",
      startSec,
      endSec: round3(startSec + length),
      fromSec: seg.startSec,
      inSec,
      transition: join ? join.kind : null,
    });
    acc = startSec + length;
  });
  return spans;
}

/** One part as it shows at a moment: which second of its own video, and how far through the part it is. */
export interface PartMoment {
  span: PartSpan;
  /** Seconds into the source video (for a photo, seconds into its time on screen). */
  atSec: number;
  /** 0 at the part's first frame, 1 at its last; drives the photo zoom. */
  progress: number;
}

/** What the screen shows at a moment: the part on top, and during a transition the part it is leaving and how far along it is. */
export interface PreviewFrame {
  main: PartMoment;
  /** The part being left, while a transition into `main` is running. */
  leaving: PartMoment | null;
  /** The transition into `main` while it runs; `progress` goes from 0 to 1. */
  transition: { kind: TransitionKind; progress: number } | null;
}

const momentOf = (span: PartSpan, t: number): PartMoment => {
  const local = Math.max(0, Math.min(span.endSec - span.startSec, t - span.startSec));
  const length = span.endSec - span.startSec;
  return { span, atSec: round3(span.fromSec + local), progress: length > 0 ? local / length : 0 };
};

/** The frame at `t` seconds of the finished video (held on the last frame past the end); null with no parts. */
export function frameAt(spans: PartSpan[], t: number): PreviewFrame | null {
  if (!spans.length) return null;
  const end = spans[spans.length - 1].endSec;
  const at = Math.max(0, Math.min(t, end - 0.001));
  // The latest part that has started is on top; during its overlap the one before it still shows underneath.
  let i = spans.length - 1;
  while (i > 0 && spans[i].startSec > at) i--;
  const span = spans[i];
  const running = i > 0 && span.transition !== null && at < span.startSec + span.inSec;
  return {
    main: momentOf(span, at),
    leaving: running ? momentOf(spans[i - 1], at) : null,
    transition: running ? { kind: span.transition!, progress: (at - span.startSec) / span.inSec } : null,
  };
}

/** The 0-based part on top at `t`, or -1 with no parts. */
export function partIndexAt(spans: PartSpan[], t: number): number {
  return frameAt(spans, t)?.main.span.index ?? -1;
}

/** The stretches of the finished video where a meme part is on screen, from where its transition in begins. */
export function memeStretches(spans: PartSpan[]): [number, number][] {
  return spans.filter((s) => s.kind === "meme").map((s) => [s.startSec, s.endSec]);
}

/** Shortest piece of a card worth showing around a meme; a sliver would only flash. */
const MIN_STRETCH_SEC = 0.2;

/**
 * Where a card from `from` to `to` actually shows: everywhere except while a meme part is on screen, since a meme
 * sits alone on screen. Pieces shorter than `MIN_STRETCH_SEC` are left out.
 */
export function visibleStretches(from: number, to: number, spans: PartSpan[]): [number, number][] {
  let pieces: [number, number][] = [[from, to]];
  for (const [ms, me] of memeStretches(spans)) {
    pieces = pieces.flatMap(([a, b]): [number, number][] => {
      if (me <= a || ms >= b) return [[a, b]];
      // The meme takes the middle out of this piece; what is left either side stays.
      const around: [number, number][] = [
        [a, Math.min(b, ms)],
        [Math.max(a, me), b],
      ];
      return around.filter(([x, y]) => y > x);
    });
  }
  return pieces.filter(([a, b]) => b - a >= MIN_STRETCH_SEC).map(([a, b]) => [round3(a), round3(b)]);
}

/** The cards on screen at `t`, in drawing order (later ones on top, as in the render); none while a meme part shows. */
export function overlaysAt(overlays: Overlay[], t: number, spans: PartSpan[] = []): Overlay[] {
  return overlays.filter((o) => visibleStretches(o.startSec, o.startSec + o.durationSec, spans).some(([a, b]) => t >= a && t <= b));
}

/** A moment worth showing for an overlay: just inside its start, so the card is on screen. */
export function showTimeOf(overlay: Pick<Overlay, "startSec" | "durationSec">): number {
  return round3(overlay.startSec + Math.min(0.5, overlay.durationSec / 2));
}
