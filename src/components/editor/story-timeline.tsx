"use client";

import { useRef } from "react";
import { Blend, Laugh, MoveRight, PanelLeftOpen, Wind, ZoomIn, type LucideIcon } from "lucide-react";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { memeLook, overlayLookKey } from "@/lib/editor/client";
import { formatTime } from "@/lib/editor/cut";
import type { PartSpan } from "@/lib/editor/preview";
import type { EditPlan, Overlay, OverlayKind, TransitionKind } from "@/lib/editor/types";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import type { Asset } from "@/lib/types";
import { cn } from "@/lib/utils";
import { usePlayback, type PlaybackClock } from "./use-playback";

interface StoryTimelineProps {
  plan: EditPlan;
  library: Asset[];
  spans: PartSpan[];
  total: number;
  clock: PlaybackClock;
  selectedId: string | null;
  /** The meme parts as the export draws them, by `overlayLookKey`. */
  overlayImages: Map<string, string>;
  onSelectPart: (segmentId: string) => void;
  onSelectOverlay: (overlay: Overlay) => void;
}

const KIND_LABEL: Record<OverlayKind, MessageKey> = { hook: "editor.timeline.hook", followup: "editor.timeline.followup" };
const KIND_STYLE: Record<OverlayKind, string> = {
  hook: "border-primary/60 bg-primary/15 text-primary",
  followup: "border-chart-4/70 bg-chart-4/20 text-foreground",
};
const JOIN_ICON: Record<Exclude<TransitionKind, "cut">, LucideIcon> = { fade: Blend, slide: MoveRight, wipe: PanelLeftOpen, zoom: ZoomIn, whip: Wind };
/** A press that moves further than this is a drag along the timeline, not a tap on a part. */
const DRAG_PX = 4;

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The finished video laid out in time: the hook and closing card on top where they show, every part below in order
 * and to scale (a meme is a part of its own, with its picture), a mark where a transition joins two parts, and the
 * playhead. Tap a part to work on it, tap a card to change it, drag anywhere to look through.
 */
export function StoryTimeline({ plan, library, spans, total, clock, selectedId, overlayImages, onSelectPart, onSelectOverlay }: StoryTimelineProps) {
  const t = useT();
  const { time } = usePlayback(clock);
  const trackRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; dragging: boolean } | null>(null);
  const dragged = useRef(false);
  const sourceById = new Map(plan.sources.map((s) => [s.id, s]));
  const pct = (sec: number) => `${total > 0 ? (sec / total) * 100 : 0}%`;
  const overlays = [...plan.overlays].sort((a, b) => a.startSec - b.startSec);

  const timeAt = (clientX: number) => {
    const rect = trackRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(total, ((clientX - rect.left) / rect.width) * total));
  };
  const onPointerDown = (e: React.PointerEvent) => {
    press.current = { x: e.clientX, dragging: false };
    dragged.current = false;
    clock.pause();
    clock.seek(timeAt(e.clientX));
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p || !(e.buttons & 1)) return;
    if (!p.dragging && Math.abs(e.clientX - p.x) > DRAG_PX) {
      p.dragging = dragged.current = true;
      // Captured only once it is a drag, so a plain tap still reaches the part or card under it.
      trackRef.current?.setPointerCapture(e.pointerId);
    }
    if (p.dragging) clock.seek(timeAt(e.clientX));
  };
  const onPointerUp = () => {
    press.current = null;
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 2 : 0.5;
    const by = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
    if (e.key === "Home" || e.key === "End") clock.seek(e.key === "Home" ? 0 : total);
    else if (by) clock.seek(clock.getState().time + by);
    else return;
    e.preventDefault();
  };

  return (
    <div className="space-y-1">
      <div
        ref={trackRef}
        className="relative touch-pan-y select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        // A drag that ended over a part is not a tap on it.
        onClickCapture={(e) => dragged.current && (e.stopPropagation(), e.preventDefault(), (dragged.current = false))}
      >
        {overlays.length > 0 && (
          <div className="relative mb-1 h-8" role="group" aria-label={t("editor.timeline.onScreen")}>
            {overlays.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => onSelectOverlay(o)}
                aria-label={t("editor.timeline.overlayAt", { label: t(KIND_LABEL[o.kind]), from: round1(o.startSec), to: round1(o.startSec + o.durationSec) })}
                className={cn(
                  "@container absolute inset-y-0 overflow-hidden rounded-md border px-1.5 text-start text-[13px] font-medium leading-[30px] transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  KIND_STYLE[o.kind],
                )}
                style={{ left: pct(o.startSec), width: pct(o.durationSec) }}
              >
                <span className="hidden truncate @min-[2.5rem]:block">{t(KIND_LABEL[o.kind])}</span>
              </button>
            ))}
          </div>
        )}
        <ol className="relative h-16" aria-label={t("editor.timeline.parts")}>
          {spans.map((span, i) => {
            const source = sourceById.get(span.sourceId);
            const asset = source && source.kind !== "meme" ? library.find((a) => a.id === source.assetId) : undefined;
            const memeUrl = source?.kind === "meme" ? overlayImages.get(overlayLookKey(memeLook(source))) : undefined;
            const length = span.endSec - span.startSec;
            const active = span.id === selectedId;
            // Two parts overlap during a transition; their blocks meet halfway through it, so they tile.
            const from = span.startSec + span.inSec / 2;
            const to = span.endSec - (spans[i + 1]?.inSec ?? 0) / 2;
            return (
              <li key={span.id} className="absolute inset-y-0" style={{ left: pct(from), width: pct(to - from) }}>
                <button
                  type="button"
                  onClick={() => onSelectPart(span.id)}
                  aria-pressed={active}
                  aria-label={t(span.kind === "meme" ? "editor.timeline.memePart" : "editor.timeline.part", { n: span.index + 1, sec: round1(length) })}
                  className={cn(
                    "@container relative block size-full overflow-hidden rounded-md border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    span.kind === "meme" ? "bg-chart-5/25" : "bg-muted",
                    active ? "border-primary" : span.kind === "meme" ? "border-chart-5/70" : "border-background",
                  )}
                >
                  {asset && <AssetThumb asset={asset} className="pointer-events-none absolute inset-0 size-full" />}
                  {memeUrl && (
                    // eslint-disable-next-line @next/next/no-img-element -- a blob drawn by the server
                    <img src={memeUrl} alt="" className="pointer-events-none absolute inset-0 size-full object-cover" />
                  )}
                  <span className="absolute start-1 top-1 flex items-center gap-1 rounded bg-black/65 px-1.5 text-[13px] font-semibold leading-5 text-white">
                    {span.kind === "meme" && <Laugh aria-hidden className="size-3" />}
                    {span.index + 1}
                  </span>
                  <span className="absolute bottom-1 start-1 hidden rounded bg-black/65 px-1 text-[11px] leading-4 text-white @min-[4rem]:block">{round1(length)} s</span>
                </button>
              </li>
            );
          })}
          {/* A transition overlaps two parts: a soft band where they meet, with its kind marked on it. */}
          {spans
            .filter((s) => s.inSec > 0 && s.transition && s.transition !== "cut")
            .map((s) => {
              const Icon = JOIN_ICON[s.transition as Exclude<TransitionKind, "cut">];
              return (
                <li key={`join-${s.id}`} aria-hidden className="pointer-events-none absolute inset-y-1 z-[3] flex items-center justify-center" style={{ left: pct(s.startSec), width: pct(s.inSec) }}>
                  <span className="absolute inset-0 rounded-sm bg-white/45 mix-blend-overlay" />
                  <span className="relative flex size-5 shrink-0 items-center justify-center rounded-full bg-background text-primary shadow">
                    <Icon className="size-3" />
                  </span>
                </li>
              );
            })}
        </ol>
        <div aria-hidden className="pointer-events-none absolute -inset-y-1 z-10 w-0.5 -translate-x-1/2 rounded bg-foreground shadow" style={{ left: pct(time) }}>
          <span className="absolute -top-1 left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-foreground" />
        </div>
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("editor.timeline.playhead")}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={round1(time)}
        aria-valuetext={formatTime(time)}
        onKeyDown={onKey}
        className="flex justify-between rounded text-[13px] tabular-nums text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span>{formatTime(0)}</span>
        <span>{formatTime(total)}</span>
      </div>
    </div>
  );
}
