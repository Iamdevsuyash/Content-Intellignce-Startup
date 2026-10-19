"use client";

import { useRef } from "react";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { formatTime } from "@/lib/editor/cut";
import { memeById } from "@/lib/editor/meme-templates";
import { moveMeme, resizeMeme } from "@/lib/editor/overlays";
import type { PartSpan } from "@/lib/editor/preview";
import type { EditPlan, Overlay, OverlayKind } from "@/lib/editor/types";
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
  /** The meme being edited, outlined on the timeline. */
  selectedMemeId?: string | null;
  /** Memes are moved and stretched right on the timeline. */
  onPlan: (plan: EditPlan) => void;
  onSelectPart: (segmentId: string) => void;
  /** Opens the card or meme; `seek` false keeps the player where a drag left it. */
  onSelectOverlay: (overlay: Overlay, seek?: boolean) => void;
}

const KIND_LABEL: Record<OverlayKind, MessageKey> = { hook: "editor.timeline.hook", meme: "editor.timeline.meme", followup: "editor.timeline.followup" };
const KIND_STYLE: Record<OverlayKind, string> = {
  hook: "border-primary/60 bg-primary/15 text-primary",
  meme: "border-chart-5/70 bg-chart-5/20 text-foreground",
  followup: "border-chart-4/70 bg-chart-4/20 text-foreground",
};
/** A press that moves further than this is a drag along the timeline, not a tap on a part. */
const DRAG_PX = 4;
/** How close to either end of a meme a press grabs that end (to stretch it) rather than the whole meme. */
const EDGE_PX = 14;

type MemeDrag = { id: string; mode: "move" | "start" | "end"; x: number; start: number; end: number; moved: boolean };
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The finished video laid out in time: the words and memes on top where they show, every part below in order
 * and to scale, and the playhead. Tap a part to work on it, tap a card to change it, drag anywhere to look through.
 */
export function StoryTimeline({ plan, library, spans, total, clock, selectedId, selectedMemeId, onPlan, onSelectPart, onSelectOverlay }: StoryTimelineProps) {
  const t = useT();
  const { time } = usePlayback(clock);
  const trackRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; dragging: boolean } | null>(null);
  const dragged = useRef(false);
  const sourceById = new Map(plan.sources.map((s) => [s.id, s]));
  const assetOf = (sourceId: string) => library.find((a) => a.id === sourceById.get(sourceId)?.assetId);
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
  // A meme is dragged by its middle to move it and by an end to make it longer or shorter; the player follows the
  // edge being moved. A press that does not move is a tap and opens the meme.
  const memeDrag = useRef<MemeDrag | null>(null);
  const onMemeDown = (o: Overlay) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const edge = Math.min(EDGE_PX, r.width / 3);
    const mode = e.clientX - r.left < edge ? "start" : r.right - e.clientX < edge ? "end" : "move";
    memeDrag.current = { id: o.id, mode, x: e.clientX, start: o.startSec, end: o.startSec + o.durationSec, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    clock.pause();
  };
  const onMemeMove = (e: React.PointerEvent) => {
    const d = memeDrag.current;
    if (!d || !trackRef.current) return;
    const px = e.clientX - d.x;
    if (!d.moved && Math.abs(px) <= DRAG_PX) return;
    d.moved = dragged.current = true;
    const by = (px / trackRef.current.getBoundingClientRect().width) * total;
    const next = d.mode === "move" ? moveMeme(plan, d.id, d.start + by) : resizeMeme(plan, d.id, d.mode, (d.mode === "start" ? d.start : d.end) + by);
    if (next !== plan) onPlan(next);
    const m = next.overlays.find((x) => x.id === d.id);
    if (m) clock.seek(d.mode === "end" ? m.startSec + m.durationSec - 0.05 : m.startSec + 0.05);
  };
  const onMemeUp = () => {
    const d = memeDrag.current;
    memeDrag.current = null;
    const m = d?.moved ? plan.overlays.find((x) => x.id === d.id) : undefined;
    if (m) onSelectOverlay(m, false);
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
            {overlays.map((o) => {
              const meme = o.kind === "meme";
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onSelectOverlay(o)}
                  onPointerDown={meme ? onMemeDown(o) : undefined}
                  onPointerMove={meme ? onMemeMove : undefined}
                  onPointerUp={meme ? onMemeUp : undefined}
                  onPointerCancel={meme ? onMemeUp : undefined}
                  aria-label={t(meme ? "editor.timeline.memeAt" : "editor.timeline.overlayAt", { label: overlayName(o, t), from: round1(o.startSec), to: round1(o.startSec + o.durationSec) })}
                  className={cn(
                    "@container absolute inset-y-0 overflow-hidden rounded-md border text-start text-[13px] font-medium leading-[30px] transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    KIND_STYLE[o.kind],
                    meme ? "cursor-grab touch-none px-3 active:cursor-grabbing" : "px-1.5",
                    meme && o.id === selectedMemeId && "ring-2 ring-chart-5 ring-offset-1 ring-offset-background",
                  )}
                  style={{ left: pct(o.startSec), width: pct(o.durationSec) }}
                >
                  <span className="hidden truncate @min-[2.5rem]:block">{t(KIND_LABEL[o.kind])}</span>
                  {/* Grips at both ends: drag one to make the meme longer or shorter. */}
                  {meme && (
                    <>
                      <span aria-hidden className="absolute inset-y-1 start-0.5 w-1 cursor-ew-resize rounded-full bg-chart-5/80" />
                      <span aria-hidden className="absolute inset-y-1 end-0.5 w-1 cursor-ew-resize rounded-full bg-chart-5/80" />
                    </>
                  )}
                </button>
              );
            })}
          </div>
        )}
        <ol className="relative h-16" aria-label={t("editor.timeline.parts")}>
          {spans.map((span, i) => {
            const asset = assetOf(span.sourceId);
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
                  aria-label={t("editor.timeline.part", { n: span.index + 1, sec: round1(length) })}
                  className={cn(
                    "@container relative block size-full overflow-hidden rounded-md border-2 bg-muted transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "border-primary" : "border-background",
                  )}
                >
                  {asset && <AssetThumb asset={asset} className="pointer-events-none absolute inset-0 size-full" />}
                  <span className="absolute start-1 top-1 rounded bg-black/65 px-1.5 text-[13px] font-semibold leading-5 text-white">{span.index + 1}</span>
                  <span className="absolute bottom-1 start-1 hidden rounded bg-black/65 px-1 text-[11px] leading-4 text-white @min-[4rem]:block">{round1(length)} s</span>
                </button>
              </li>
            );
          })}
          {/* A transition overlaps two parts: shown as a soft band where they meet. */}
          {spans.filter((s) => s.inSec > 0).map((s) => (
            <li key={`join-${s.id}`} aria-hidden className="pointer-events-none absolute inset-y-1 z-[3] rounded-sm bg-white/45 mix-blend-overlay" style={{ left: pct(s.startSec), width: pct(s.inSec) }} />
          ))}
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

function overlayName(o: Overlay, t: ReturnType<typeof useT>): string {
  if (o.kind !== "meme") return t(KIND_LABEL[o.kind]);
  const tpl = memeById(o.templateId);
  return tpl ? `${t(KIND_LABEL.meme)}: ${t(tpl.label)}` : t(KIND_LABEL.meme);
}
