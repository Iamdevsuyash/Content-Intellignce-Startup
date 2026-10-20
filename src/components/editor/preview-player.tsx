"use client";

import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { Loader2, Pause, Play } from "lucide-react";
import { assetFileUrl } from "@/components/assets/asset-thumb";
import { Button } from "@/components/ui/button";
import { memeLook, overlayLookKey } from "@/lib/editor/client";
import { formatTime } from "@/lib/editor/cut";
import { PHOTO_ZOOM, frameAt, overlaysAt, type PartMoment, type PartSpan, type PreviewFrame } from "@/lib/editor/preview";
import type { EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import { useLookFilter } from "./look-filter";
import { usePlayback, type PlaybackClock } from "./use-playback";

interface PreviewPlayerProps {
  plan: EditPlan;
  spans: PartSpan[];
  clock: PlaybackClock;
  /** The cards and memes as the export draws them, by `overlayLookKey`. */
  overlayImages: Map<string, string>;
  /** Length of the finished video. */
  total: number;
}

/** Further apart than this, a playing video is moved back in step with the clock. */
const DRIFT_SEC = 0.3;

/**
 * The finished video, played in the browser while editing: every part in order (memes as parts of their own) with
 * the lighting, the slow zoom on photos, the transitions (close to how the export draws them) and the cards on top.
 * Under it, which part is on screen and how it joins the next, so the owner can follow the video part by part.
 * Silent, like the export. The server still makes the real MP4; this only shows what it will contain and when.
 */
export function PreviewPlayer({ plan, spans, clock, overlayImages, total }: PreviewPlayerProps) {
  const t = useT();
  const { time, playing, waiting } = usePlayback(clock);
  const fx = useLookFilter(plan.look);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const snapshot = useRef<HTMLCanvasElement>(null);
  const snapshotFor = useRef<string | null>(null);
  const mainSource = useRef<string | null>(null);
  /** Where each paused video should be; a seek that lands late is moved on to the latest wish. */
  const target = useRef(new Map<string, number>());
  const frame = frameAt(spans, time);
  const sources = useMemo(() => plan.sources.filter((s) => plan.segments.some((seg) => seg.sourceId === s.id)), [plan.sources, plan.segments]);
  const sameSourceJoin = frame?.leaving && frame.leaving.span.sourceId === frame.main.span.sourceId;

  // Keep every video in step with the clock: the part on screen (and the one it is leaving) plays at the right
  // second, the next part waits ready at its first frame, the rest are paused.
  useEffect(() => {
    if (!frame) return;
    const { main, leaving } = frame;
    mainSource.current = main.span.kind === "video" ? main.span.sourceId : null;
    // Two chunks of the same video meet: freeze the last frame of the first one, then move the video to the second.
    if (sameSourceJoin && snapshotFor.current !== main.span.id) {
      const el = videos.current.get(main.span.sourceId);
      const canvas = snapshot.current;
      if (el && canvas && el.videoWidth) {
        canvas.width = el.videoWidth;
        canvas.height = el.videoHeight;
        try {
          canvas.getContext("2d")?.drawImage(el, 0, 0);
        } catch {
          /* the frame could not be copied; the join shows over black */
        }
      }
      snapshotFor.current = main.span.id;
    } else if (!sameSourceJoin) snapshotFor.current = null;

    const want = new Map<string, number>();
    if (leaving && !sameSourceJoin && leaving.span.kind === "video") want.set(leaving.span.sourceId, leaving.atSec);
    if (main.span.kind === "video") want.set(main.span.sourceId, main.atSec);
    const next = spans[main.span.index + 1];
    target.current.clear();
    for (const [sourceId, el] of videos.current) {
      const at = want.get(sourceId);
      if (at === undefined) {
        if (!el.paused) el.pause();
        if (next?.kind === "video" && next.sourceId === sourceId) seekTo(target.current, el, sourceId, next.fromSec);
        continue;
      }
      if (playing) {
        if (Math.abs(el.currentTime - at) > DRIFT_SEC) el.currentTime = at;
        if (el.paused) void el.play().catch(() => undefined);
      } else {
        if (!el.paused) el.pause();
        seekTo(target.current, el, sourceId, at);
      }
    }
    const shown = mainSource.current ? videos.current.get(mainSource.current) : undefined;
    clock.hold(playing && !!shown && shown.readyState < 3);
    // `frame` follows `time` and `spans`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [time, playing, spans, sameSourceJoin]);

  const onReady = (sourceId: string) => (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const el = e.currentTarget;
    const wanted = target.current.get(sourceId);
    if (el.paused && wanted !== undefined) seekTo(target.current, el, sourceId, wanted);
    if (mainSource.current === sourceId && el.readyState >= 3) clock.hold(false);
  };
  const onWaiting = (sourceId: string) => () => {
    if (mainSource.current === sourceId) clock.hold(true);
  };

  const shownOverlays = overlaysAt(plan.overlays, time, spans).flatMap((o) => {
    const url = overlayImages.get(overlayLookKey(o));
    return url ? [{ id: o.id, url }] : [];
  });

  return (
    <div className="space-y-2">
      {fx.defs}
      <button
        type="button"
        onClick={() => clock.toggle()}
        aria-label={t(playing ? "editor.player.pause" : "editor.player.play")}
        className="relative mx-auto block aspect-[9/16] w-[min(100%,calc(52vh*9/16))] overflow-hidden md:w-[min(100%,calc(72vh*9/16))] rounded-xl bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {/* Lighting applies to the footage only, as in the export; the cards keep their colours. The footage is its own
            layer (isolate), so the stacking of a transition's two pictures never lifts them over the cards. */}
        <span className="absolute inset-0 isolate block" style={fx.style}>
          <canvas ref={snapshot} aria-hidden className="absolute inset-0 size-full object-cover" style={sameSourceJoin ? layerStyle(frame!, frame!.leaving!, "leaving") : HIDDEN} />
          {sources.map((s) => {
            const style = sourceStyle(frame, s.id, Boolean(sameSourceJoin));
            if (s.kind === "meme") {
              const url = overlayImages.get(overlayLookKey(memeLook(s)));
              // The meme is drawn by the server; until it arrives its part shows a quiet stand-in.
              return url ? (
                // eslint-disable-next-line @next/next/no-img-element -- a blob drawn by the server
                <img key={s.id} src={url} alt="" draggable={false} className="absolute inset-0 size-full object-cover" style={style} />
              ) : (
                <span key={s.id} aria-hidden className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-950 text-sm text-white/70" style={style}>
                  {t("editor.memes.previewLoading")}
                </span>
              );
            }
            return s.kind === "video" ? (
              <video
                key={s.id}
                ref={(el) => {
                  if (el) videos.current.set(s.id, el);
                  else videos.current.delete(s.id);
                }}
                src={assetFileUrl(s.assetId)}
                muted
                playsInline
                preload={style.visibility === "hidden" ? "metadata" : "auto"}
                onCanPlay={onReady(s.id)}
                onPlaying={onReady(s.id)}
                onSeeked={onReady(s.id)}
                onWaiting={onWaiting(s.id)}
                aria-hidden
                className="absolute inset-0 size-full object-cover"
                style={style}
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- auth-gated file route
              <img key={s.id} src={assetFileUrl(s.assetId)} alt="" draggable={false} className="absolute inset-0 size-full object-cover" style={style} />
            );
          })}
        </span>
        {shownOverlays.map((o) => (
          // eslint-disable-next-line @next/next/no-img-element -- a blob drawn by the server
          <img key={o.id} src={o.url} alt="" className="pointer-events-none absolute inset-0 size-full" />
        ))}
        {waiting && <Loader2 aria-hidden className="absolute left-1/2 top-1/2 size-8 -translate-x-1/2 -translate-y-1/2 animate-spin text-white/80" />}
        {!playing && (
          // In a corner, so it never covers the words of a card.
          <span aria-hidden className="absolute bottom-3 start-3 flex size-10 items-center justify-center rounded-full bg-black/55 text-white">
            <Play className="ms-0.5 size-5" />
          </span>
        )}
      </button>
      <div className="flex items-center justify-center gap-3">
        <Button type="button" size="sm" variant="secondary" onClick={() => clock.toggle()}>
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />} {t(playing ? "editor.player.pause" : "editor.player.play")}
        </Button>
        <span className="text-sm tabular-nums text-muted-foreground" aria-label={t("editor.player.at", { now: formatTime(time), total: formatTime(total) })}>
          {formatTime(time)} / {formatTime(total)}
        </span>
      </div>
      {frame && <NowShowing frame={frame} parts={spans.length} />}
    </div>
  );
}

const KIND_KEY = { video: "editor.player.kindVideo", photo: "editor.player.kindPhoto", meme: "editor.player.kindMeme" } as const;
const JOIN_KEY = { cut: "editor.join.cut", fade: "editor.join.fade", slide: "editor.join.slide", wipe: "editor.join.wipe", zoom: "editor.join.zoom", whip: "editor.join.whip" } as const;

/** Which part is on screen ("Part 2 of 4 · Meme"), and while a transition runs, which one ("Fade into part 3"). */
function NowShowing({ frame, parts }: { frame: PreviewFrame; parts: number }) {
  const t = useT();
  const { span } = frame.main;
  return (
    <p className="text-center text-[13px] text-muted-foreground">
      <span className="font-medium text-foreground">{t("editor.player.nowPart", { n: span.index + 1, total: parts, kind: t(KIND_KEY[span.kind]) })}</span>
      {frame.transition && <> · {t("editor.player.joining", { kind: t(JOIN_KEY[frame.transition.kind]), n: span.index + 1 })}</>}
    </p>
  );
}

const HIDDEN: CSSProperties = { visibility: "hidden" };

/** Moves a paused video to `sec`, remembering it so a seek still running is followed by this one when it lands. */
function seekTo(targets: Map<string, number>, el: HTMLVideoElement, sourceId: string, sec: number) {
  targets.set(sourceId, sec);
  if (!el.seeking && Math.abs(el.currentTime - sec) > 0.04) el.currentTime = sec;
}

/** How one source file shows at this frame: as the part on screen, as the part being left, or not at all. */
function sourceStyle(frame: PreviewFrame | null, sourceId: string, sameSourceJoin: boolean): CSSProperties {
  if (!frame) return HIDDEN;
  if (frame.main.span.sourceId === sourceId) return layerStyle(frame, frame.main, "main");
  if (!sameSourceJoin && frame.leaving?.span.sourceId === sourceId) return layerStyle(frame, frame.leaving, "leaving");
  return HIDDEN;
}

/**
 * A part's picture at this frame. Photos zoom slowly from the centre, as in the export. During a transition the
 * incoming part (`main`) and the outgoing one (`leaving`) move like ffmpeg's xfade of the same name, closely enough
 * to judge it; the export is the exact version.
 */
function layerStyle(frame: PreviewFrame, moment: PartMoment, role: "main" | "leaving"): CSSProperties {
  const zoom = moment.span.kind === "photo" ? `scale(${1 + PHOTO_ZOOM * moment.progress})` : "";
  const base: CSSProperties = { zIndex: role === "main" ? 2 : 1, transform: zoom || undefined };
  const tr = frame.transition;
  if (!tr) return base;
  const p = tr.progress;
  switch (tr.kind) {
    case "fade":
      return role === "main" ? { ...base, opacity: p } : base;
    case "slide":
      return { ...base, transform: `translateX(${role === "main" ? (1 - p) * 100 : -p * 100}%) ${zoom}` };
    case "wipe":
      return role === "main" ? { ...base, clipPath: `inset(0 0 0 ${(1 - p) * 100}%)` } : base;
    case "whip": {
      const edge = (1 - p) * 120 - 10;
      const mask = `linear-gradient(to right, transparent ${edge - 10}%, black ${edge + 10}%)`;
      return role === "main" ? { ...base, maskImage: mask, WebkitMaskImage: mask } : base;
    }
    case "zoom":
      // The outgoing picture grows and fades away over the incoming one.
      return role === "leaving" ? { ...base, zIndex: 3, opacity: 1 - p, transform: `scale(${1 + p}) ${zoom}` } : base;
    case "cut":
      return base;
  }
}
