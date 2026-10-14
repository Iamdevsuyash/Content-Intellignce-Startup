"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, Scissors, StepBack, StepForward } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatTime, setRange, splitPart, stepFrames, thumbCount, videoSourceOf } from "@/lib/editor/cut";
import { MIN_SEGMENT_SEC, NEUTRAL_LOOK, type EditPlan, type Look } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import { useLookFilter } from "./look-filter";
import { useFilmstrip } from "./use-filmstrip";

interface CutterProps {
  plan: EditPlan;
  segmentId: string;
  /** URL of the source video (the access-checked file route). */
  src: string;
  /** The whole video's lighting, shown on the preview and the frames. */
  look?: Look;
  onPlan: (plan: EditPlan) => void;
}

type Handle = "start" | "end";

/**
 * Cuts one video part: a preview, a strip of frames with two handles for the part to keep, frame-by-frame
 * steps, and a split button that makes chunks. The chosen range is also written out above the strip.
 */
export function Cutter({ plan, segmentId, src, look = NEUTRAL_LOOK, onPlan }: CutterProps) {
  const t = useT();
  const found = videoSourceOf(plan, segmentId);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(found?.segment.startSec ?? 0);
  const [playing, setPlaying] = useState(false);
  const [width, setWidth] = useState(560);
  const duration = found?.durationSec ?? 0;
  const start = found?.segment.startSec ?? 0;
  const end = found?.segment.endSec ?? 0;
  const strip = useFilmstrip(src, duration, thumbCount(width));
  const fx = useLookFilter(look);
  const others = found ? plan.segments.filter((s) => s.id !== segmentId && s.sourceId === found.segment.sourceId) : [];

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const seek = useCallback((time: number) => {
    const v = videoRef.current;
    if (v) v.currentTime = time;
    setNow(time);
  }, []);

  // While playing, follow the video smoothly and stop at the end of the chosen part.
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v) {
        if (v.currentTime >= end - 0.02) {
          v.pause();
          v.currentTime = start;
          setNow(start);
          setPlaying(false);
          return;
        }
        setNow(v.currentTime);
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, start, end]);

  if (!found) return null;

  const timeAt = (clientX: number) => {
    const rect = trackRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((clientX - rect.left) / rect.width) * duration));
  };
  const move = (which: Handle, time: number) => {
    const next = which === "start" ? setRange(plan, segmentId, time, end) : setRange(plan, segmentId, start, time);
    onPlan(next);
    seek(Math.max(0, Math.min(duration, time)));
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (playing) {
      v.pause();
      setPlaying(false);
      return;
    }
    if (v.currentTime < start || v.currentTime >= end - 0.05) v.currentTime = start;
    void v.play().then(() => setPlaying(true), () => setPlaying(false));
  };

  const split = () => {
    const next = splitPart(plan, segmentId, now);
    if (next === plan) return toast.error(t("editor.cut.splitTooSmall", { sec: MIN_SEGMENT_SEC }));
    onPlan(next);
  };

  const pct = (sec: number) => `${(sec / duration) * 100}%`;
  const onHandleKey = (which: Handle) => (e: React.KeyboardEvent) => {
    const step = e.altKey ? 1 / 30 : e.shiftKey ? 1 : 0.1;
    const dir = e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    move(which, (which === "start" ? start : end) + dir * step);
  };

  const handle = (which: Handle) => {
    const value = which === "start" ? start : end;
    return (
      <button
        type="button"
        role="slider"
        aria-label={t(which === "start" ? "editor.cut.startHandle" : "editor.cut.endHandle")}
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={value}
        aria-valuetext={formatTime(value)}
        onKeyDown={onHandleKey(which)}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && move(which, timeAt(e.clientX))}
        className="absolute inset-y-0 z-10 w-4 -translate-x-1/2 cursor-ew-resize touch-none rounded-sm bg-primary shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ left: pct(value) }}
      >
        <span className="mx-auto block h-6 w-0.5 rounded bg-primary-foreground/80" />
      </button>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 rounded-lg bg-primary/10 px-3 py-2 text-sm" aria-live="polite">
        <span className="font-medium text-primary">{t("editor.cut.selection", { start: formatTime(start), end: formatTime(end), sec: Math.round((end - start) * 10) / 10 })}</span>
        <span className="hidden text-xs text-muted-foreground sm:inline">{t("editor.cut.hint")}</span>
      </div>

      {fx.defs}
      <video ref={videoRef} src={src} playsInline preload="metadata" onLoadedMetadata={() => seek(start)} onPause={() => setPlaying(false)} className="mx-auto aspect-[9/16] max-h-[46vh] rounded-xl bg-black" style={fx.style} />

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button type="button" size="icon" variant="outline" aria-label={t("editor.cut.frameBack")} onClick={() => seek(stepFrames(now, -1, duration))}>
          <StepBack className="size-4" />
        </Button>
        <Button type="button" onClick={togglePlay}>
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />} {t(playing ? "editor.cut.pause" : "editor.cut.play")}
        </Button>
        <Button type="button" size="icon" variant="outline" aria-label={t("editor.cut.frameForward")} onClick={() => seek(stepFrames(now, 1, duration))}>
          <StepForward className="size-4" />
        </Button>
        <Button type="button" variant="secondary" onClick={split}>
          <Scissors className="size-4" /> {t("editor.cut.split")}
        </Button>
      </div>

      {/* The strip clips its frames and shading to rounded corners; the handles sit outside that clip so the one at either end of the video can still be grabbed. */}
      <div ref={trackRef} className="relative h-16 select-none" onPointerDown={(e) => (e.target === e.currentTarget || (e.target as HTMLElement).dataset.strip ? seek(timeAt(e.clientX)) : undefined)}>
        <div className="absolute inset-0 overflow-hidden rounded-lg bg-muted" data-strip="1">
          <div className="flex size-full" data-strip="1" style={fx.style}>
            {strip.frames.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- small canvas-made data URL
              <img key={i} src={src} alt="" draggable={false} data-strip="1" className="h-full min-w-0 flex-1 object-cover" />
            ))}
          </div>
          {strip.failed && <p className="absolute inset-0 flex items-center justify-center px-3 text-center text-xs text-muted-foreground">{t("editor.cut.noThumbs")}</p>}
          <div className="pointer-events-none absolute inset-y-0 left-0 bg-black/55" style={{ width: pct(start) }} />
          <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/55" style={{ width: `${100 - (end / duration) * 100}%` }} />
          <div className="pointer-events-none absolute inset-y-0 border-y-2 border-primary" style={{ left: pct(start), width: `${((end - start) / duration) * 100}%` }} />
          {/* The other chunks of this video stay visible, so a split never looks like the rest was thrown away. */}
          {others.map((o) => (
            <div key={o.id} className="pointer-events-none absolute inset-y-0 border-x border-y-2 border-dashed border-primary/70 bg-primary/35" style={{ left: pct(o.startSec), width: `${((o.endSec - o.startSec) / duration) * 100}%` }} />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-y-0 z-0 w-0.5 bg-white shadow mix-blend-difference" style={{ left: pct(now) }} />
        {handle("start")}
        {handle("end")}
      </div>
      <div className="flex justify-between text-[11px] text-muted-foreground">
        <span>{formatTime(0)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  );
}
