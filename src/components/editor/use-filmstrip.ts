"use client";

import { useEffect, useState } from "react";
import { thumbTimes } from "@/lib/editor/cut";

const THUMB = { width: 72, height: 128 };

interface Filmstrip {
  /** JPEG data URLs, filled in from the start as they are ready. */
  frames: string[];
  /** The browser could not read frames from this video (for example, blocked cross-origin storage). */
  failed: boolean;
}

/**
 * Thumbnails of a video for the timeline: a hidden <video> seeks to the middle of each slice and the
 * frame is drawn small onto a canvas. Everything happens in the browser; nothing is uploaded or analysed.
 */
export function useFilmstrip(src: string, durationSec: number, count: number): Filmstrip {
  const key = `${src}|${durationSec}|${count}`;
  const [state, setState] = useState<Filmstrip & { key: string }>({ key: "", frames: [], failed: false });

  useEffect(() => {
    let cancelled = false;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.crossOrigin = "anonymous";
    video.src = src;
    const canvas = document.createElement("canvas");
    canvas.width = THUMB.width;
    canvas.height = THUMB.height;
    const ctx = canvas.getContext("2d");
    const frames: string[] = [];

    const seek = (t: number) =>
      new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve();
        video.onerror = () => reject(new Error("video"));
        video.currentTime = t;
      });

    (async () => {
      try {
        await new Promise<void>((resolve, reject) => {
          video.onloadedmetadata = () => resolve();
          video.onerror = () => reject(new Error("video"));
        });
        if (!ctx || !video.videoWidth) throw new Error("no frames");
        // Cover-crop each frame to the thumbnail's 9:16 shape.
        const want = THUMB.width / THUMB.height;
        const have = video.videoWidth / video.videoHeight;
        const sw = have > want ? video.videoHeight * want : video.videoWidth;
        const sh = have > want ? video.videoHeight : video.videoWidth / want;
        const sx = (video.videoWidth - sw) / 2;
        const sy = (video.videoHeight - sh) / 2;
        for (const t of thumbTimes(durationSec, count)) {
          if (cancelled) return;
          await seek(Math.min(t, Math.max(0, video.duration - 0.05)));
          ctx.drawImage(video, sx, sy, sw, sh, 0, 0, THUMB.width, THUMB.height);
          frames.push(canvas.toDataURL("image/jpeg", 0.6));
          if (!cancelled) setState({ key, frames: [...frames], failed: false });
        }
      } catch {
        if (!cancelled) setState({ key, frames: [], failed: true });
      }
    })();

    return () => {
      cancelled = true;
      video.removeAttribute("src");
      video.load();
    };
  }, [src, durationSec, count, key]);

  return state.key === key ? { frames: state.frames, failed: state.failed } : { frames: [], failed: false };
}
