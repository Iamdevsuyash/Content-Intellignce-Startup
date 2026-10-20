"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export interface PlaybackState {
  /** Seconds into the finished video. */
  time: number;
  playing: boolean;
  /** Playing, but held while the picture on screen loads. */
  waiting: boolean;
}

/** A picture that has not loaded after this long is let go, so the preview never stalls for good. */
const MAX_HOLD_MS = 2500;

/**
 * The live preview's clock, in seconds of the finished video. It is the master: the player's videos follow it,
 * and it waits while the video on screen is still loading (`hold`), so the picture never runs behind the time.
 * Kept outside React state so only what shows the time redraws while it plays.
 */
export class PlaybackClock {
  private state: PlaybackState = { time: 0, playing: false, waiting: false };
  private duration = 0;
  private heldSince: number | null = null;
  /** Where `playRange` stops; null plays to the end. */
  private stopAt: number | null = null;
  private frame = 0;
  private last = 0;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getState = () => this.state;

  setDuration(sec: number) {
    this.duration = Math.max(0, sec);
    if (this.state.time > this.duration) this.set({ time: this.duration });
  }

  play() {
    if (this.state.playing || this.duration <= 0) return;
    // Playing from the very end starts again.
    this.set({ playing: true, time: this.state.time >= this.duration - 0.05 ? 0 : this.state.time });
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  /** Plays one stretch (a single part) and stops at its end, where it stays so the owner sees how the part ends. */
  playRange(from: number, to: number) {
    this.pause();
    this.seek(from);
    this.play();
    this.stopAt = Math.min(this.duration, to);
  }

  pause() {
    this.stopAt = null;
    if (!this.state.playing) return;
    cancelAnimationFrame(this.frame);
    this.heldSince = null;
    this.set({ playing: false, waiting: false });
  }

  toggle() {
    if (this.state.playing) this.pause();
    else this.play();
  }

  seek(sec: number) {
    this.stopAt = null;
    this.set({ time: Math.max(0, Math.min(this.duration, sec)) });
  }

  /** While the picture on screen is still loading, time stands still (for at most `MAX_HOLD_MS`). */
  hold(waiting: boolean) {
    if (waiting && !this.state.playing) return;
    if (waiting) this.heldSince ??= performance.now();
    else this.heldSince = null;
    if (waiting !== this.state.waiting) this.set({ waiting });
  }

  dispose() {
    cancelAnimationFrame(this.frame);
  }

  private tick = (now: number) => {
    // A long gap (a background tab) is not played through.
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const held = this.heldSince !== null && now - this.heldSince < MAX_HOLD_MS;
    if (!held) {
      const time = this.state.time + dt;
      const end = this.stopAt ?? this.duration;
      if (time >= end) {
        this.heldSince = null;
        this.stopAt = null;
        this.set({ time: end, playing: false, waiting: false });
        return;
      }
      this.set({ time });
    }
    this.frame = requestAnimationFrame(this.tick);
  };

  private set(next: Partial<PlaybackState>) {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((l) => l());
  }
}

/** One clock for the editing screen, kept to the video's length. */
export function usePlaybackClock(duration: number): PlaybackClock {
  const [clock] = useState(() => new PlaybackClock());
  useEffect(() => clock.setDuration(duration), [clock, duration]);
  useEffect(() => () => clock.dispose(), [clock]);
  return clock;
}

const SERVER_STATE: PlaybackState = { time: 0, playing: false, waiting: false };

/** The clock's time and whether it plays; redraws the caller on every tick. */
export function usePlayback(clock: PlaybackClock): PlaybackState {
  return useSyncExternalStore(clock.subscribe, clock.getState, () => SERVER_STATE);
}
